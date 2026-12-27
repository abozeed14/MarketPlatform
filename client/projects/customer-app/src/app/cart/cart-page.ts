import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth';
import {
  CartItemDto,
  CartService,
  OrdersService,
  PricingType,
  SelectionMode,
  ZoneDto,
  apiErrorDetail,
  toUserMessage,
} from '@shared/data-access';
import { CardAddControl, provideIcons } from '@shared/ui';
import {
  formatAmount,
  formatApproxWeightKg,
  formatEgp,
  formatWeightKgLabel,
  isEgyptianMobile,
} from '@shared/utils';
import { LucideAngularModule, ShoppingBag, ShoppingCart } from 'lucide-angular';

/**
 * Cart (`/cart`) — the invoice-style list.
 *
 * Every amount shown is the API's: the subtotal and each line total come from
 * the server cart, and the delivery fee comes from the chosen zone. The grand
 * total is the sum of those two API values and is labelled as an estimate while
 * the cart holds weighed items (their final price is fixed at packing).
 *
 * Guests are identified by their phone, so a guest with no remembered phone is
 * asked for one before the cart can be fetched.
 */
@Component({
  selector: 'mp-cart-page',
  imports: [RouterLink, CardAddControl, LucideAngularModule],
  providers: [provideIcons({ ShoppingBag, ShoppingCart })],
  templateUrl: './cart-page.html',
  styleUrl: './cart-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CartPage {
  private readonly cartService = inject(CartService);
  private readonly orders = inject(OrdersService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly cart = this.cartService.cart;
  protected readonly loading = this.cartService.loading;
  protected readonly hasWeighedItems = this.cartService.hasWeighedItems;
  protected readonly estimateNotice = this.cartService.estimateNotice;
  protected readonly isEmpty = this.cartService.isEmpty;
  protected readonly guestPhone = this.cartService.guestPhone;

  protected readonly busyItemId = signal<number | null>(null);
  protected readonly errorText = signal<string | null>(null);

  protected readonly phoneInput = signal('');
  protected readonly phoneError = signal<string | null>(null);

  protected readonly zones = signal<readonly ZoneDto[]>([]);
  protected readonly selectedZoneId = signal<number | null>(null);

  /** A signed-in customer's cart comes from the token, not from a phone. */
  protected readonly isRegistered = computed(() => this.auth.role() === 'Customer');

  protected readonly needsGuestPhone = computed(
    () => !this.isRegistered() && this.guestPhone() === null,
  );

  protected readonly subtotalText = computed(() => formatEgp(this.cart().estimatedTotal));

  protected readonly selectedZone = computed(
    () => this.zones().find((zone) => zone.id === this.selectedZoneId()) ?? null,
  );

  protected readonly deliveryFeeText = computed(() => {
    const zone = this.selectedZone();
    return zone ? formatEgp(zone.deliveryFee) : '';
  });

  /** Subtotal + the chosen zone's fee; hidden until a zone is chosen. */
  protected readonly totalText = computed(() => {
    const zone = this.selectedZone();
    return zone ? formatEgp(this.cart().estimatedTotal + zone.deliveryFee) : '';
  });

  protected readonly clearDisabled = computed(() => this.busyItemId() !== null);

  constructor() {
    this.orders
      .getZones()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (zones) => this.zones.set(zones),
        error: () => this.zones.set([]),
      });

    if (this.isRegistered() || this.guestPhone() !== null) this.loadCart();
  }

  protected isWeighed(item: CartItemDto): boolean {
    return item.pricingType === PricingType.Weighed;
  }

  /**
   * The line's per-unit detail under the name: the piece price, the chosen
   * unit weight («½ كيلو»), or the approximate weight an EGP amount buys
   * («≈ ٠٫٤٢ كجم»).
   */
  protected metaText(item: CartItemDto): string {
    if (item.selectionMode === SelectionMode.Amount) {
      const totalWeight = item.totalWeightKg ?? item.weightKg ?? 0;
      return totalWeight > 0 ? `≈ ${formatApproxWeightKg(totalWeight)}` : '';
    }
    if (item.selectionMode === SelectionMode.Weight) {
      return formatWeightKgLabel(item.selectionUnitValue);
    }
    return formatEgp(item.pricePerUnit);
  }

  /**
   * The stepper's value, formatted exactly like the card's: the piece count,
   * the whole line's weight («½ كيلو»…) or the whole line's amount
   * («١٠٠ جنيه»…).
   */
  protected valueLabel(item: CartItemDto): string {
    if (item.selectionMode === SelectionMode.Amount) {
      return `${formatAmount(item.selectionUnitValue * item.quantity)} جنيه`;
    }
    if (item.selectionMode === SelectionMode.Weight) {
      const totalWeight = item.totalWeightKg ?? item.selectionUnitValue * item.quantity;
      return formatWeightKgLabel(totalWeight);
    }
    return formatAmount(item.quantity);
  }

  /**
   * The highest number of units the line may hold before it pushes the line's
   * weight past the product's cap — so `+` can never request an over-max weight.
   */
  protected maxUnits(item: CartItemDto): number {
    if (item.selectionMode === SelectionMode.Piece) return 99;
    const unitWeight = item.weightKg;
    if (unitWeight === null || unitWeight <= 0) return 99;
    const maxWeight = item.maxWeightKg && item.maxWeightKg > 0 ? item.maxWeightKg : 10;
    return Math.max(1, Math.floor(maxWeight / unitWeight));
  }

  protected lineTotalText(item: CartItemDto): string {
    return formatEgp(item.estimatedLineTotal);
  }

  /** Option label for a delivery zone, e.g. `مدينة نصر — توصيل ٢٠ ج.م`. */
  protected zoneLabel(zone: ZoneDto): string {
    return `${zone.name} — توصيل ${formatEgp(zone.deliveryFee)}`;
  }

  protected onZoneChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedZoneId.set(value ? Number(value) : null);
  }

  protected onPhoneInput(event: Event): void {
    this.phoneInput.set((event.target as HTMLInputElement).value);
    this.phoneError.set(null);
  }

  protected onPhoneSubmit(event: Event): void {
    event.preventDefault();
    const value = this.phoneInput().trim();
    if (!isEgyptianMobile(value)) {
      this.phoneError.set('رقم التليفون مش مظبوط. لازم يكون ١١ رقم وبيبدأ بـ 01، زي 01001234567.');
      return;
    }
    this.cartService.setGuestPhone(value);
    this.phoneError.set(null);
    this.loadCart();
  }

  protected onQuantityChange(item: CartItemDto, quantity: number): void {
    if (quantity <= 0) {
      this.removeItem(item);
      return;
    }
    if (quantity === item.quantity) return;

    this.busyItemId.set(item.id);
    // The selection is re-stated so the server recomputes weight and estimate
    // from it (never a client-side amount); the note is echoed because
    // omitting it would clear it server-side.
    this.cartService
      .updateItem(item.id, {
        quantity,
        selectionMode: item.selectionMode,
        selectionUnitValue: item.selectionUnitValue,
        itemNote: item.itemNote,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.busyItemId.set(null),
        error: (error: unknown) => {
          this.busyItemId.set(null);
          this.errorText.set(this.describe(error));
        },
      });
  }

  protected removeItem(item: CartItemDto): void {
    this.busyItemId.set(item.id);
    this.cartService
      .removeItem(item.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.busyItemId.set(null),
        error: (error: unknown) => {
          this.busyItemId.set(null);
          this.errorText.set(this.describe(error));
        },
      });
  }

  protected clearCart(): void {
    this.busyItemId.set(-1);
    this.cartService
      .clear()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.busyItemId.set(null),
        error: (error: unknown) => {
          this.busyItemId.set(null);
          this.errorText.set(this.describe(error));
        },
      });
  }

  private loadCart(): void {
    this.cartService
      .load()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.errorText.set(null),
        error: (error: unknown) => this.errorText.set(this.describe(error)),
      });
  }

  /** Prefers the API's own Arabic explanation, then a generic next step. */
  private describe(error: unknown): string {
    const apiError = error as Parameters<typeof apiErrorDetail>[0];
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
