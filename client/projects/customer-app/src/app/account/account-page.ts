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
  ApiError,
  CustomerProfileDto,
  IdentityService,
  OrderListItemDto,
  OrdersService,
  TrackLatestOrderDto,
  UpdateAddressRequest,
  ZoneDto,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { SelectControl, SelectOption, provideIcons } from '@shared/ui';
import {
  ORDER_STATUS_CLASS,
  ORDER_STATUS_LABEL,
  formatDateTime,
  formatEgp,
  isEgyptianMobile,
} from '@shared/utils';
import {
  Briefcase,
  FileText,
  House,
  LogIn,
  LogOut,
  LucideAngularModule,
  MapPin,
  Pencil,
  Phone,
  Plus,
  SearchX,
  Star,
  Trash2,
  UserRound,
  X,
} from 'lucide-angular';

/** The API caps a customer at five saved addresses. */
const ADDRESS_LIMIT = 5;

/** How many orders the account page shows in one page. */
const ORDERS_PAGE_SIZE = 30;

/** The friendly placeholder shown when the customer has not set a name. */
const NO_NAME = 'عميل ماركت الاقصي';

/**
 * The market's phone number for the guest "call the market" line under the
 * tracking result. `StoreSettings` carries no phone field yet, so this is a
 * clearly-marked placeholder for Mohamed to replace with the real number — it
 * is deliberately all-zeros after the country code, not a plausible-looking
 * mobile, so it can never be mistaken for the real line.
 *
 * TODO(Mohamed): set the market's real phone number here.
 */
const STORE_PHONE = '+200000000000';

/** Which mode the single add/edit form is currently in. */
type FormMode = 'add' | 'edit';

/**
 * Account (`/account`) — serves both audiences.
 *
 * A signed-in customer sees their profile, saved addresses and their orders
 * (`GET /identity/orders`; tapping an order opens the existing `/track` view).
 * A guest sees a login card and a phone-only tracking form
 * (`POST /orders/track-by-phone`), which returns only the latest order's status,
 * timing and total — never lines, address or name.
 *
 * Nothing here computes money or invents data: the profile comes from
 * `GET /identity/me`, each address's zone name is resolved from the real zones
 * list, and every write goes through `IdentityService` then re-reads the list.
 */
@Component({
  selector: 'mp-account-page',
  imports: [RouterLink, SelectControl, LucideAngularModule],
  providers: [
    provideIcons({
      Briefcase,
      FileText,
      House,
      LogIn,
      LogOut,
      MapPin,
      Pencil,
      Phone,
      Plus,
      SearchX,
      Star,
      Trash2,
      UserRound,
      X,
    }),
  ],
  templateUrl: './account-page.html',
  styleUrl: './account-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountPage {
  private readonly auth = inject(AuthService);
  private readonly identity = inject(IdentityService);
  private readonly orders = inject(OrdersService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** A signed-in customer gets the full page; everyone else is a guest. */
  protected readonly isCustomer = computed(() => this.auth.role() === 'Customer');

  /** The store contact shown on the guest tracking messages (see `STORE_PHONE`). */
  protected readonly storePhone = STORE_PHONE;

  /** Exposed so the template labels/classes the order exactly as the history did. */
  protected readonly statusLabel = ORDER_STATUS_LABEL;
  protected readonly statusClass = ORDER_STATUS_CLASS;
  protected readonly formatDateTime = formatDateTime;
  protected readonly formatEgp = formatEgp;

  protected readonly profile = signal<CustomerProfileDto | null>(null);
  protected readonly profileLoading = signal(true);

  protected readonly addresses = signal<readonly AddressDto[]>([]);
  protected readonly addressesLoading = signal(true);

  protected readonly zones = signal<readonly ZoneDto[]>([]);
  protected readonly zonesLoading = signal(true);

  /** The customer's own order history, newest first. */
  protected readonly myOrders = signal<readonly OrderListItemDto[]>([]);
  protected readonly myOrdersLoading = signal(false);
  protected readonly myOrdersError = signal<string | null>(null);

  /** A profile load failure takes over the page — no half-rendered cards. */
  protected readonly pageError = signal<string | null>(null);
  protected readonly addressesError = signal<string | null>(null);
  protected readonly zonesError = signal<string | null>(null);
  protected readonly loggingOut = signal(false);

  // --- guest phone-only tracking ----------------------------------------
  protected readonly trackPhone = signal('');
  protected readonly tracking = signal(false);
  protected readonly trackError = signal<string | null>(null);
  /** Latest order for a guest phone (status/timing/total only). */
  protected readonly trackOrder = signal<TrackLatestOrderDto | null>(null);
  /** The phone owns an account — no order data is shown. */
  protected readonly trackRegistered = signal(false);
  /** No account and no order for the phone. */
  protected readonly trackNotFound = signal(false);

  // --- the one add/edit form --------------------------------------------
  protected readonly formOpen = signal(false);
  protected readonly formMode = signal<FormMode>('add');
  protected readonly editingId = signal<number | null>(null);
  protected readonly formZoneId = signal<number | null>(null);
  protected readonly formDetails = signal('');
  protected readonly formLabel = signal('');
  protected readonly formIsDefault = signal(false);
  protected readonly formSubmitting = signal(false);
  protected readonly formError = signal<string | null>(null);

  private readonly zoneById = computed<Map<number, ZoneDto>>(() => {
    const map = new Map<number, ZoneDto>();
    for (const zone of this.zones()) map.set(zone.id, zone);
    return map;
  });

  protected readonly isAtLimit = computed(() => this.addresses().length >= ADDRESS_LIMIT);

  /** True when the customer has a real name to show (never the phone number). */
  protected readonly hasRealName = computed(() => {
    const profile = this.profile();
    const name = profile?.name?.trim();
    return !!name && name !== profile?.phone;
  });

  /** The header name — the real name, or the friendly placeholder. */
  protected readonly displayName = computed(() =>
    this.hasRealName() ? this.profile()!.name!.trim() : NO_NAME,
  );

  /** The avatar letter, or an empty string when the user icon is shown instead. */
  protected readonly avatarLetter = computed(() => this.displayName().charAt(0));

  constructor() {
    // A guest only gets the login card + tracking; no account calls are made.
    if (!this.isCustomer()) return;
    this.loadProfile();
    this.loadAddresses();
    this.loadZones();
    this.loadMyOrders();
  }

  // --- option labelling --------------------------------------------------

  /** Option label for a delivery zone, e.g. `مدينة نصر — توصيل ٢٠ ج.م`. */
  protected zoneLabel(zone: ZoneDto): string {
    return `${zone.name} — توصيل ${formatEgp(zone.deliveryFee)}`;
  }

  /** The zones as shared-select options (the label carries the fee). */
  protected readonly zoneSelectOptions = computed<readonly SelectOption[]>(() =>
    this.zones().map((zone) => ({ value: String(zone.id), label: this.zoneLabel(zone) })),
  );

  /** The saved address's zone, or undefined when it is unknown. */
  private addressZone(address: AddressDto): ZoneDto | undefined {
    return this.zoneById().get(address.zoneId);
  }

  /** The saved address's zone name, or an empty string when it is unknown. */
  protected addressZoneName(address: AddressDto): string {
    return this.addressZone(address)?.name ?? '';
  }

  /** Card title: the label, falling back to the zone name, then a plain default. */
  protected addressTitle(address: AddressDto): string {
    return address.label?.trim() || this.addressZoneName(address) || 'عنوان محفوظ';
  }

  /** The muted zone + fee line, e.g. `العرب · توصيل ٢٥ ج.م`. */
  protected addressMeta(address: AddressDto): string {
    const zone = this.addressZone(address);
    return zone ? `${zone.name} · توصيل ${formatEgp(zone.deliveryFee)}` : '';
  }

  /** A Lucide icon name that suits the address title (home / work / pin). */
  protected addressIcon(address: AddressDto): string {
    const title = this.addressTitle(address);
    if (/بيت|home/i.test(title)) return 'house';
    if (/شغل|عمل|work|office/i.test(title)) return 'briefcase';
    return 'map-pin';
  }

  // --- guest tracking ----------------------------------------------------

  protected onTrackPhoneInput(event: Event): void {
    this.trackPhone.set((event.target as HTMLInputElement).value);
    this.trackError.set(null);
  }

  /** Phone-only lookup — the number alone, no order number. */
  protected onTrackSubmit(event: Event): void {
    event.preventDefault();
    if (this.tracking()) return;

    const phone = this.trackPhone().replace(/\s/g, '');
    if (!isEgyptianMobile(phone)) {
      this.clearTrackResult();
      this.trackError.set(
        'رقم التليفون مش مظبوط. اكتب رقم موبايل مصري صحيح بيبدأ بـ 01، زي 01001234567.',
      );
      return;
    }

    this.tracking.set(true);
    this.trackError.set(null);
    this.clearTrackResult();
    this.orders
      .trackByPhone(phone)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.tracking.set(false);
          if (response.result === 'Registered') {
            this.trackRegistered.set(true);
          } else if (response.order) {
            this.trackOrder.set(response.order);
          } else {
            this.trackNotFound.set(true);
          }
        },
        error: (error: unknown) => {
          this.tracking.set(false);
          const apiError = toApiError(error);
          // 404 means no account and no order for this phone — the friendly case.
          if (apiError.status === 404) {
            this.trackNotFound.set(true);
            return;
          }
          this.trackError.set(apiErrorDetail(apiError) ?? toUserMessage(apiError));
        },
      });
  }

  /** Drops every guest tracking result so a new lookup starts clean. */
  private clearTrackResult(): void {
    this.trackOrder.set(null);
    this.trackRegistered.set(false);
    this.trackNotFound.set(false);
  }

  // --- session -----------------------------------------------------------

  protected onLogout(): void {
    if (this.loggingOut()) return;
    this.loggingOut.set(true);
    // `logout` always clears locally, so the navigation runs even if the API call fails.
    this.auth
      .logout()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => void this.router.navigateByUrl('/') });
  }

  /** Re-runs every load of the page, from the clean error state. */
  protected onRetry(): void {
    this.pageError.set(null);
    this.loadProfile();
    this.loadAddresses();
    this.loadZones();
    this.loadMyOrders();
  }

  // --- the shared add/edit form -----------------------------------------

  /** Opens the form empty for a new address. */
  protected openAdd(): void {
    this.formMode.set('add');
    this.editingId.set(null);
    this.formZoneId.set(null);
    this.formDetails.set('');
    this.formLabel.set('');
    this.formIsDefault.set(false);
    this.formError.set(null);
    this.formOpen.set(true);
  }

  /** Opens the form prefilled for an existing address. */
  protected startEdit(address: AddressDto): void {
    this.formMode.set('edit');
    this.editingId.set(address.id);
    this.formZoneId.set(address.zoneId);
    this.formDetails.set(address.details);
    this.formLabel.set(address.label ?? '');
    this.formIsDefault.set(address.isDefault);
    this.formError.set(null);
    this.formOpen.set(true);
  }

  /** Closes the form without saving. */
  protected cancelEdit(): void {
    this.formOpen.set(false);
    this.editingId.set(null);
    this.formError.set(null);
  }

  /** Closes when the scrim itself is tapped — not when a click bubbles from the sheet. */
  protected onBackdropClick(event: Event): void {
    if (event.target === event.currentTarget) this.cancelEdit();
  }

  protected onFormZoneChange(value: string): void {
    this.formZoneId.set(value ? Number(value) : null);
  }

  protected onFormDetailsInput(event: Event): void {
    this.formDetails.set((event.target as HTMLTextAreaElement).value);
  }

  protected onFormLabelInput(event: Event): void {
    this.formLabel.set((event.target as HTMLInputElement).value);
  }

  protected onFormDefaultChange(event: Event): void {
    this.formIsDefault.set((event.target as HTMLInputElement).checked);
  }

  protected onFormSubmit(event: Event): void {
    event.preventDefault();
    if (this.formSubmitting()) return;

    const mode = this.formMode();
    const id = this.editingId();
    if (mode === 'add' && this.isAtLimit()) return;
    if (mode === 'edit' && id === null) return;

    const zoneId = this.formZoneId();
    const details = this.formDetails().trim();
    if (zoneId === null) {
      this.formError.set('اختار المنطقة الأول عشان نحسب التوصيل.');
      return;
    }
    if (!details) {
      this.formError.set('اكتب العنوان بالتفصيل عشان المندوب يوصلك من غير ما يسأل.');
      return;
    }

    const label = this.formLabel().trim() || null;
    const isDefault = this.formIsDefault();

    this.formSubmitting.set(true);
    this.formError.set(null);

    const request$ =
      mode === 'add'
        ? this.identity.createAddress({ zoneId, details, label, isDefault })
        : this.identity.updateAddress(id!, { zoneId, details, label, isDefault });

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.formSubmitting.set(false);
        this.formOpen.set(false);
        this.editingId.set(null);
        this.loadAddresses();
      },
      error: (error: unknown) => {
        this.formSubmitting.set(false);
        this.formError.set(this.describeAddressError(error));
      },
    });
  }

  /** Promote an address to default by re-sending it unchanged with `isDefault`. */
  protected makeDefault(address: AddressDto): void {
    if (address.isDefault) return;
    const request: UpdateAddressRequest = {
      zoneId: address.zoneId,
      details: address.details,
      label: address.label,
      isDefault: true,
    };
    this.addressesError.set(null);
    this.identity
      .updateAddress(address.id, request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loadAddresses(),
        error: (error: unknown) => this.addressesError.set(this.describe(error)),
      });
  }

  protected removeAddress(address: AddressDto): void {
    const confirmed = window.confirm('متأكد إنك عايز تمسح العنوان ده؟ مش هينفع ترجّعه بعد كده.');
    if (!confirmed) return;

    this.addressesError.set(null);
    this.identity
      .deleteAddress(address.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loadAddresses(),
        error: (error: unknown) => this.addressesError.set(this.describe(error)),
      });
  }

  // --- loading -----------------------------------------------------------

  private loadProfile(): void {
    this.profileLoading.set(true);
    this.pageError.set(null);
    this.identity
      .getProfile()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (profile) => {
          this.profile.set(profile);
          this.profileLoading.set(false);
        },
        error: (error: unknown) => {
          this.profileLoading.set(false);
          this.pageError.set(this.describe(error));
        },
      });
  }

  private loadAddresses(): void {
    this.addressesLoading.set(true);
    this.addressesError.set(null);
    this.identity
      .getAddresses()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (addresses) => {
          this.addresses.set(addresses);
          this.addressesLoading.set(false);
        },
        error: (error: unknown) => {
          this.addresses.set([]);
          this.addressesLoading.set(false);
          this.addressesError.set(this.describe(error));
        },
      });
  }

  private loadZones(): void {
    this.zonesLoading.set(true);
    this.zonesError.set(null);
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
          this.zonesError.set(this.describe(error));
        },
      });
  }

  private loadMyOrders(): void {
    this.myOrdersLoading.set(true);
    this.myOrdersError.set(null);
    this.identity
      .getMyOrders(1, ORDERS_PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.myOrders.set(data?.items ?? []);
          this.myOrdersLoading.set(false);
        },
        error: (error: unknown) => {
          this.myOrders.set([]);
          this.myOrdersLoading.set(false);
          this.myOrdersError.set(this.describe(error));
        },
      });
  }

  // --- errors ------------------------------------------------------------

  /** The API's own Arabic explanation, else plain-Arabic guidance with a next step. */
  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }

  /** Adds the five-address cap's own message when the API signals it. */
  private describeAddressError(error: unknown): string {
    const apiError = toApiError(error);
    if (apiError.status === 409 && this.hasCode(apiError, 'ADDRESS_LIMIT_REACHED')) {
      return 'وصلت إلى الحد الأقصى للعناوين — تقدر تحفظ ٥ عناوين بالكتير. امسح عنوان قديم لو عايز تضيف واحد جديد.';
    }
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }

  private hasCode(error: ApiError, code: string): boolean {
    return error.errors.some((entry) => entry.startsWith(code));
  }
}
