import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { AuthService } from '@shared/auth';
import {
  AddressDto,
  ApiError,
  CreateAddressRequest,
  CustomerProfileDto,
  IdentityService,
  OrdersService,
  UpdateAddressRequest,
  ZoneDto,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { formatEgp } from '@shared/utils';

/** The API caps a customer at five saved addresses. */
const ADDRESS_LIMIT = 5;

/**
 * Account (`/account`) — the signed-in customer's profile and saved addresses.
 *
 * Nothing here computes money or invents data: the profile comes from
 * `GET /identity/me`, each address's zone name is resolved from the real zones
 * list, and every write goes through `IdentityService` then re-reads the list.
 */
@Component({
  selector: 'mp-account-page',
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

  protected readonly profile = signal<CustomerProfileDto | null>(null);
  protected readonly profileLoading = signal(true);

  protected readonly addresses = signal<readonly AddressDto[]>([]);
  protected readonly addressesLoading = signal(true);

  protected readonly zones = signal<readonly ZoneDto[]>([]);
  protected readonly zonesLoading = signal(true);

  /** A profile load failure takes over the page — no half-rendered cards. */
  protected readonly pageError = signal<string | null>(null);
  protected readonly addressesError = signal<string | null>(null);
  protected readonly zonesError = signal<string | null>(null);
  protected readonly loggingOut = signal(false);

  // --- "add address" form ------------------------------------------------
  protected readonly addZoneId = signal<number | null>(null);
  protected readonly addDetails = signal('');
  protected readonly addLabel = signal('');
  protected readonly addIsDefault = signal(false);
  protected readonly addSubmitting = signal(false);
  protected readonly addError = signal<string | null>(null);

  // --- inline "edit address" form ---------------------------------------
  protected readonly editingId = signal<number | null>(null);
  protected readonly editZoneId = signal<number | null>(null);
  protected readonly editDetails = signal('');
  protected readonly editLabel = signal('');
  protected readonly editIsDefault = signal(false);
  protected readonly editSubmitting = signal(false);
  protected readonly editError = signal<string | null>(null);

  private readonly zoneById = computed<Map<number, ZoneDto>>(() => {
    const map = new Map<number, ZoneDto>();
    for (const zone of this.zones()) map.set(zone.id, zone);
    return map;
  });

  protected readonly isAtLimit = computed(() => this.addresses().length >= ADDRESS_LIMIT);

  constructor() {
    this.loadProfile();
    this.loadAddresses();
    this.loadZones();
  }

  // --- option labelling --------------------------------------------------

  /** Option label for a delivery zone, e.g. `مدينة نصر — توصيل ٢٠ ج.م`. */
  protected zoneLabel(zone: ZoneDto): string {
    return `${zone.name} — توصيل ${formatEgp(zone.deliveryFee)}`;
  }

  /** The saved address's zone name, or an empty string when it is unknown. */
  protected addressZoneName(address: AddressDto): string {
    return this.zoneById().get(address.zoneId)?.name ?? '';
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
  }

  // --- add form ----------------------------------------------------------

  protected onAddZoneChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.addZoneId.set(value ? Number(value) : null);
  }

  protected onAddDetailsInput(event: Event): void {
    this.addDetails.set((event.target as HTMLTextAreaElement).value);
  }

  protected onAddLabelInput(event: Event): void {
    this.addLabel.set((event.target as HTMLInputElement).value);
  }

  protected onAddDefaultChange(event: Event): void {
    this.addIsDefault.set((event.target as HTMLInputElement).checked);
  }

  protected onAddSubmit(event: Event): void {
    event.preventDefault();
    if (this.addSubmitting() || this.isAtLimit()) return;

    const zoneId = this.addZoneId();
    const details = this.addDetails().trim();
    if (zoneId === null) {
      this.addError.set('اختار المنطقة الأول عشان نحسب التوصيل.');
      return;
    }
    if (!details) {
      this.addError.set('اكتب العنوان بالتفصيل عشان المندوب يوصلك من غير ما يسأل.');
      return;
    }

    const request: CreateAddressRequest = {
      zoneId,
      details,
      label: this.addLabel().trim() || null,
      isDefault: this.addIsDefault(),
    };

    this.addSubmitting.set(true);
    this.addError.set(null);
    this.identity
      .createAddress(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.addSubmitting.set(false);
          this.resetAddForm();
          this.loadAddresses();
        },
        error: (error: unknown) => {
          this.addSubmitting.set(false);
          this.addError.set(this.describeAddressError(error));
        },
      });
  }

  // --- edit form ---------------------------------------------------------

  protected startEdit(address: AddressDto): void {
    this.editingId.set(address.id);
    this.editZoneId.set(address.zoneId);
    this.editDetails.set(address.details);
    this.editLabel.set(address.label ?? '');
    this.editIsDefault.set(address.isDefault);
    this.editError.set(null);
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.editError.set(null);
  }

  protected onEditZoneChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.editZoneId.set(value ? Number(value) : null);
  }

  protected onEditDetailsInput(event: Event): void {
    this.editDetails.set((event.target as HTMLTextAreaElement).value);
  }

  protected onEditLabelInput(event: Event): void {
    this.editLabel.set((event.target as HTMLInputElement).value);
  }

  protected onEditDefaultChange(event: Event): void {
    this.editIsDefault.set((event.target as HTMLInputElement).checked);
  }

  protected onEditSubmit(event: Event): void {
    event.preventDefault();
    const id = this.editingId();
    if (id === null || this.editSubmitting()) return;

    const zoneId = this.editZoneId();
    const details = this.editDetails().trim();
    if (zoneId === null) {
      this.editError.set('اختار المنطقة الأول عشان نحسب التوصيل.');
      return;
    }
    if (!details) {
      this.editError.set('اكتب العنوان بالتفصيل عشان المندوب يوصلك من غير ما يسأل.');
      return;
    }

    const request: UpdateAddressRequest = {
      zoneId,
      details,
      label: this.editLabel().trim() || null,
      isDefault: this.editIsDefault(),
    };

    this.editSubmitting.set(true);
    this.editError.set(null);
    this.identity
      .updateAddress(id, request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.editSubmitting.set(false);
          this.editingId.set(null);
          this.loadAddresses();
        },
        error: (error: unknown) => {
          this.editSubmitting.set(false);
          this.editError.set(this.describe(error));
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

  private resetAddForm(): void {
    this.addZoneId.set(null);
    this.addDetails.set('');
    this.addLabel.set('');
    this.addIsDefault.set(false);
    this.addError.set(null);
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
