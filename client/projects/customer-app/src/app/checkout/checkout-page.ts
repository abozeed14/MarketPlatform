import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth';
import {
  AddressDto,
  AvailableSlotDto,
  CartService,
  CreateOrderRequest,
  DeliveryType,
  IdentityService,
  OrderAddressRequest,
  OrdersService,
  PaymentMethod,
  ZoneDto,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import {
  formatEgp,
  formatPaymentMethodLabel,
  formatTime,
  isEgyptianMobile,
} from '@shared/utils';
import { CreditCard, LucideAngularModule, ShoppingCart, Zap } from 'lucide-angular';

type AddressMode = 'saved' | 'new';
type DeliveryDay = 'today' | 'tomorrow';

/**
 * Checkout (`/checkout`) — guest and registered checkout.
 *
 * Nothing money-related is computed here: the subtotal is the server cart's
 * `estimatedTotal`, the delivery fee is the chosen zone's `deliveryFee`, and the
 * grand total is only the sum of those two API values (shown only once a zone
 * is known, and labelled `تقديري` while the cart holds weighed items). The order
 * number comes from the API on success — never generated here.
 *
 * The order's items come from the request body, not from the cart, so the
 * request maps the cart's lines explicitly.
 */
@Component({
  selector: 'mp-checkout-page',
  imports: [RouterLink, LucideAngularModule],
  providers: [provideIcons({ CreditCard, ShoppingCart, Zap })],
  templateUrl: './checkout-page.html',
  styleUrl: './checkout-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckoutPage {
  private readonly cartService = inject(CartService);
  private readonly orders = inject(OrdersService);
  private readonly identity = inject(IdentityService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly DeliveryType = DeliveryType;

  /** The MVP's only payment method, labelled from the shared helper (no hardcoded copy). */
  protected readonly paymentMethodLabel = formatPaymentMethodLabel(PaymentMethod.CashOnDelivery);

  protected readonly cart = this.cartService.cart;
  protected readonly loading = this.cartService.loading;
  protected readonly isEmpty = this.cartService.isEmpty;
  protected readonly hasWeighedItems = this.cartService.hasWeighedItems;
  protected readonly estimateNotice = this.cartService.estimateNotice;
  protected readonly guestPhone = this.cartService.guestPhone;

  /** A signed-in customer's checkout comes from the token, not from a phone. */
  protected readonly isRegistered = computed(() => this.auth.role() === 'Customer');

  // --- delivery-details form --------------------------------------------
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly newAddressDetails = signal('');
  protected readonly note = signal('');

  // --- zones -------------------------------------------------------------
  protected readonly zones = signal<readonly ZoneDto[]>([]);
  protected readonly zonesLoading = signal(true);
  protected readonly selectedZoneId = signal<number | null>(null);

  // --- saved addresses (registered customers) ----------------------------
  protected readonly savedAddresses = signal<readonly AddressDto[]>([]);
  protected readonly addressMode = signal<AddressMode>('new');
  protected readonly selectedAddressId = signal<number | null>(null);

  // --- delivery type / slots --------------------------------------------
  protected readonly deliveryType = signal<DeliveryType>(DeliveryType.Asap);
  protected readonly day = signal<DeliveryDay>('today');
  protected readonly slots = signal<readonly AvailableSlotDto[]>([]);
  protected readonly slotsLoading = signal(false);
  protected readonly selectedSlotId = signal<number | null>(null);

  // --- submission --------------------------------------------------------
  protected readonly submitting = signal(false);
  protected readonly errorText = signal<string | null>(null);

  private readonly zoneById = computed<Map<number, ZoneDto>>(() => {
    const map = new Map<number, ZoneDto>();
    for (const zone of this.zones()) map.set(zone.id, zone);
    return map;
  });

  protected readonly selectedSavedAddress = computed<AddressDto | null>(() => {
    const id = this.selectedAddressId();
    return this.savedAddresses().find((address) => address.id === id) ?? null;
  });

  protected readonly usingSavedAddress = computed(() => {
    if (!this.isRegistered() || this.addressMode() !== 'saved') return false;
    return this.selectedSavedAddress() !== null;
  });

  /** True when the zone picker + details textarea must be shown. */
  protected readonly showNewAddressForm = computed(
    () => !this.isRegistered() || this.addressMode() === 'new',
  );

  /** The zone the order is going to — from a saved address or the picker. */
  protected readonly effectiveZoneId = computed<number | null>(() => {
    const saved = this.selectedSavedAddress();
    return this.usingSavedAddress() && saved ? saved.zoneId : this.selectedZoneId();
  });

  protected readonly selectedZone = computed<ZoneDto | null>(() => {
    const id = this.effectiveZoneId();
    return id === null ? null : (this.zoneById().get(id) ?? null);
  });

  protected readonly initialLoading = computed(() => this.loading() || this.zonesLoading());

  protected readonly subtotalText = computed(() => formatEgp(this.cart().estimatedTotal));

  protected readonly deliveryFeeText = computed(() => {
    const zone = this.selectedZone();
    return zone ? formatEgp(zone.deliveryFee) : '';
  });

  /** Subtotal + the resolved zone's fee; empty until a zone is known. */
  protected readonly totalText = computed(() => {
    const zone = this.selectedZone();
    return zone ? formatEgp(this.cart().estimatedTotal + zone.deliveryFee) : '';
  });

  /**
   * The API's slot list is not filtered by zone, so only slots that apply to
   * the chosen zone (or to any zone) may be shown.
   */
  protected readonly slotsForZone = computed<readonly AvailableSlotDto[]>(() => {
    const zoneId = this.effectiveZoneId();
    return this.slots().filter((slot) => slot.zoneId === null || slot.zoneId === zoneId);
  });

  constructor() {
    this.orders
      .getZones()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (zones) => {
          this.zones.set(zones);
          this.zonesLoading.set(false);
        },
        error: (error: unknown) => {
          this.zones.set([]);
          this.zonesLoading.set(false);
          this.errorText.set(this.describe(error));
        },
      });

    if (this.isRegistered()) {
      this.loadProfile();
      this.loadAddresses();
    } else {
      this.phone.set(this.guestPhone() ?? '');
    }

    if (this.isRegistered() || this.guestPhone() !== null) this.loadCart();
  }

  // --- option labelling --------------------------------------------------

  /** Option label for a delivery zone, e.g. `مدينة نصر — توصيل ٢٠ ج.م`. */
  protected zoneLabel(zone: ZoneDto): string {
    return `${zone.name} — توصيل ${formatEgp(zone.deliveryFee)}`;
  }

  protected slotLabel(slot: AvailableSlotDto): string {
    return slot.label || formatTime(slot.startsAt);
  }

  protected slotIsFull(slot: AvailableSlotDto): boolean {
    return slot.remainingCapacity <= 0;
  }

  protected addressZoneName(address: AddressDto): string {
    return this.zoneById().get(address.zoneId)?.name ?? '';
  }

  // --- form handlers -----------------------------------------------------

  protected onNameInput(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  protected onPhoneInput(event: Event): void {
    this.phone.set((event.target as HTMLInputElement).value);
  }

  protected onNoteInput(event: Event): void {
    this.note.set((event.target as HTMLInputElement).value);
  }

  protected onAddressInput(event: Event): void {
    this.newAddressDetails.set((event.target as HTMLTextAreaElement).value);
  }

  protected onZoneChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedZoneId.set(value ? Number(value) : null);
    this.selectedSlotId.set(null);
  }

  protected selectAddress(id: number): void {
    this.addressMode.set('saved');
    this.selectedAddressId.set(id);
    this.selectedSlotId.set(null);
  }

  protected chooseNewAddress(): void {
    this.addressMode.set('new');
    this.selectedSlotId.set(null);
  }

  protected setDelivery(type: DeliveryType): void {
    if (this.deliveryType() === type) return;
    this.deliveryType.set(type);
    this.selectedSlotId.set(null);
    if (type === DeliveryType.Scheduled) this.loadSlots();
    else this.slots.set([]);
  }

  protected setDay(day: DeliveryDay): void {
    if (this.day() === day) return;
    this.day.set(day);
    this.selectedSlotId.set(null);
    if (this.deliveryType() === DeliveryType.Scheduled) this.loadSlots();
  }

  protected selectSlot(slotId: number): void {
    this.selectedSlotId.set(slotId);
  }

  // --- submit ------------------------------------------------------------

  protected onSubmit(event: Event): void {
    event.preventDefault();
    if (this.submitting()) return;

    if (this.isEmpty()) {
      this.errorText.set('السلة فاضية — ضيف منتجات الأول قبل ما تأكد الطلب.');
      return;
    }

    const phone = this.phone().trim();
    if (!isEgyptianMobile(phone)) {
      this.errorText.set('رقم التليفون مش مظبوط. لازم يكون ١١ رقم وبيبدأ بـ 01، زي 01001234567.');
      return;
    }

    const usingSaved = this.usingSavedAddress();
    const zoneId = this.effectiveZoneId();
    const details = this.newAddressDetails().trim();

    if (!usingSaved) {
      if (zoneId === null) {
        this.errorText.set('اختار منطقة التوصيل عشان نحسب رسوم التوصيل صح.');
        return;
      }
      if (details.length < 8) {
        this.errorText.set(
          'اكتب العنوان بالتفصيل (شارع وعمارة على الأقل) عشان المندوب يوصلك من غير ما يتصل يسأل.',
        );
        return;
      }
    }

    if (this.deliveryType() === DeliveryType.Scheduled && this.selectedSlotId() === null) {
      this.errorText.set('اختار فترة التوصيل (ساعتين) أو اختار «فوري».');
      return;
    }

    this.errorText.set(null);

    const address: OrderAddressRequest = usingSaved
      ? { addressId: this.selectedAddressId() }
      : { zoneId, details };

    const request: CreateOrderRequest = {
      phone,
      name: this.name().trim(),
      address,
      deliveryType: this.deliveryType(),
      slotId: this.deliveryType() === DeliveryType.Scheduled ? this.selectedSlotId() : null,
      items: this.cart().items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        weightKg: item.weightKg,
        itemNote: item.itemNote,
      })),
      orderNote: this.note().trim() || null,
    };

    this.submitting.set(true);
    this.orders
      .createOrder(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (order) => {
          this.submitting.set(false);
          this.cartService.reset();
          void this.router.navigate(['/checkout/success'], {
            queryParams: { order: order.orderNumber, phone },
          });
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.errorText.set(this.describe(error));
          // A full slot means the day's list changed — reload it.
          if (this.isSlotFull(error)) this.loadSlots();
        },
      });
  }

  // --- loading -----------------------------------------------------------

  private loadCart(): void {
    this.cartService
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: (error: unknown) => this.errorText.set(this.describe(error)),
      });
  }

  private loadProfile(): void {
    this.identity
      .getProfile()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (profile) => {
          this.name.set(profile.name);
          // The account phone must be sent unchanged; the API rejects a mismatch.
          this.phone.set(profile.phone);
        },
        error: (error: unknown) => this.errorText.set(this.describe(error)),
      });
  }

  private loadAddresses(): void {
    this.identity
      .getAddresses()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (addresses) => {
          this.savedAddresses.set(addresses);
          if (addresses.length) {
            const preferred = addresses.find((address) => address.isDefault) ?? addresses[0];
            this.addressMode.set('saved');
            this.selectedAddressId.set(preferred.id);
          } else {
            this.addressMode.set('new');
            this.selectedAddressId.set(null);
          }
        },
        error: () => {
          // No saved addresses available — fall back to the new-address form.
          this.savedAddresses.set([]);
          this.addressMode.set('new');
          this.selectedAddressId.set(null);
        },
      });
  }

  private loadSlots(): void {
    const date = this.cairoDate(this.day() === 'tomorrow' ? 1 : 0);
    this.slotsLoading.set(true);
    this.orders
      .getAvailableSlots(date)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (slots) => {
          this.slots.set(slots);
          this.slotsLoading.set(false);
        },
        error: (error: unknown) => {
          this.slots.set([]);
          this.slotsLoading.set(false);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /** Today/tomorrow as the Cairo calendar `YYYY-MM-DD`. */
  private cairoDate(offsetDays: number): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(
      new Date(Date.now() + offsetDays * 86_400_000),
    );
  }

  /** Prefers the API's own Arabic explanation, then a generic next step. */
  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }

  private isSlotFull(error: unknown): boolean {
    const apiError = toApiError(error);
    return (
      apiError.status === 409 && apiError.errors.some((entry) => entry.startsWith('SLOT_FULL'))
    );
  }
}
