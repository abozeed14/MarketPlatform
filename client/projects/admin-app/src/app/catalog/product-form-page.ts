import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import {
  ArrowRight,
  BadgePercent,
  CircleCheck,
  Info,
  LucideAngularModule,
  Power,
  RefreshCw,
  Save,
  Scale,
  Star,
  TriangleAlert,
  X,
} from 'lucide-angular';
import {
  AdminCatalogService,
  AdminProductOutcome,
  CategoryDto,
  CreateProductRequest,
  PricingType,
  ProductDto,
  ProductUnit,
  UpdateProductRequest,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import {
  formatAmount,
  formatEgp,
  formatPackLabel,
  formatPricePerUnit,
  formatUnitLabel,
  isAbsoluteHttpUrl,
} from '@shared/utils';
import {
  DEFAULT_MAX_WEIGHT_KG,
  DEFAULT_MIN_WEIGHT_KG,
  FEATURED_RAIL_LIMIT,
  MOST_REQUESTED_RAIL_LIMIT,
  PRESET_PACKS,
  PRICING_TYPE_LABEL,
  PRODUCT_UNITS,
} from './admin-catalog-labels';
import { ImageField } from './image-field';

type Mode = 'new' | 'edit';

interface Toast {
  readonly kind: 'ok' | 'err';
  readonly text: string;
}

const TOAST_MS = 5000;

/**
 * Product create (`/catalog/products/new`) and edit (`/catalog/products/:id`).
 *
 * Create posts every documented field (§2.5) and lands on the edit screen so
 * staff can then set the featured flag and an offer — those are separate
 * endpoints (§2.14/§2.15) that need an existing product.
 *
 * Edit is split by contract, because §2.6 deliberately cannot change everything:
 *   - the main form saves name/description/image/unit/price/active and, for a
 *     weighed product, the custom-weight bounds (min/max, §2.6);
 *   - the weight packs are their own save (§2.8), and only the API's returned
 *     `EstimatedPrice` per pack is shown — never computed here;
 *   - availability (§2.7), featured (§2.14) and the offer (§2.15) are separate
 *     controls, each reflecting the API's returned product at once.
 * Pricing type and category are shown read-only when editing: §2.6 cannot change
 * them, so offering them would be a lie.
 */
@Component({
  selector: 'mp-product-form-page',
  imports: [RouterLink, LucideAngularModule, ImageField],
  providers: [
    provideIcons({
      ArrowRight,
      BadgePercent,
      CircleCheck,
      Info,
      Power,
      RefreshCw,
      Save,
      Scale,
      Star,
      TriangleAlert,
      X,
    }),
  ],
  templateUrl: './product-form-page.html',
  styleUrl: './product-form-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductFormPage {
  private readonly catalog = inject(AdminCatalogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** Exposed for the template's lookups. */
  protected readonly PricingType = PricingType;
  protected readonly pricingTypeLabel = PRICING_TYPE_LABEL;
  protected readonly presetPacks = PRESET_PACKS;
  protected readonly productUnits = PRODUCT_UNITS;
  protected readonly defaultMin = DEFAULT_MIN_WEIGHT_KG;
  protected readonly defaultMax = DEFAULT_MAX_WEIGHT_KG;
  protected readonly featuredLimit = FEATURED_RAIL_LIMIT;
  protected readonly mostRequestedLimit = MOST_REQUESTED_RAIL_LIMIT;

  /** Exposed so the template only formats values the API returned. */
  protected readonly formatAmount = formatAmount;
  protected readonly formatEgp = formatEgp;
  protected readonly formatPackLabel = formatPackLabel;
  protected readonly formatPricePerUnit = formatPricePerUnit;
  protected readonly formatUnitLabel = formatUnitLabel;

  protected readonly mode = signal<Mode>('new');
  protected readonly productId = signal<number | null>(null);
  protected readonly product = signal<ProductDto | null>(null);
  protected readonly categories = signal<readonly CategoryDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly busy = signal(false);
  protected readonly toast = signal<Toast | null>(null);

  // --- form draft ----------------------------------------------------------
  protected readonly nameAr = signal('');
  protected readonly nameEn = signal('');
  protected readonly description = signal('');
  protected readonly imageUrl = signal('');
  protected readonly categoryId = signal<number | null>(null);
  protected readonly pricingType = signal<PricingType>(PricingType.Fixed);
  protected readonly unit = signal<ProductUnit>(ProductUnit.Piece);
  protected readonly pricePerUnit = signal('');
  protected readonly isActive = signal(true);
  protected readonly minWeightKg = signal('');
  protected readonly maxWeightKg = signal('');
  /** The selected preset packs (0.25/0.5/1/2 kg). */
  protected readonly packs = signal<readonly number[]>([]);
  protected readonly offerPercent = signal('');

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly isNew = computed(() => this.mode() === 'new');
  protected readonly isWeighed = computed(() => this.pricingType() === PricingType.Weighed);
  /** True only when the loaded product actually carries a server offer. */
  protected readonly hasDiscount = computed(() => {
    const product = this.product();
    return product !== null && product.discountedPrice !== null;
  });
  protected readonly categoryName = computed(
    () => this.product()?.categoryNameAr ?? this.categoryNameFromList(),
  );

  constructor() {
    this.loadCategories();
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const idParam = params.get('id');
      const id = idParam !== null ? Number.parseInt(idParam, 10) : Number.NaN;
      if (Number.isInteger(id) && id > 0) {
        this.mode.set('edit');
        this.productId.set(id);
        this.loadProduct(id);
      } else {
        this.mode.set('new');
        this.productId.set(null);
        this.loading.set(false);
      }
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.toastTimer));
  }

  // --- draft handlers ------------------------------------------------------

  protected onNameArInput(event: Event): void {
    this.nameAr.set((event.target as HTMLInputElement).value);
  }

  protected onNameEnInput(event: Event): void {
    this.nameEn.set((event.target as HTMLInputElement).value);
  }

  protected onDescriptionInput(event: Event): void {
    this.description.set((event.target as HTMLTextAreaElement).value);
  }

  /** The `mp-image-field` value: an uploaded URL or a pasted one. */
  protected onImageChange(imageUrl: string): void {
    this.imageUrl.set(imageUrl);
  }

  protected onCategoryChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.categoryId.set(value ? Number.parseInt(value, 10) : null);
  }

  protected setPricingType(type: PricingType): void {
    this.pricingType.set(type);
    if (type === PricingType.Fixed) this.packs.set([]);
  }

  protected onUnitChange(event: Event): void {
    const value = Number.parseInt((event.target as HTMLSelectElement).value, 10);
    if (Number.isInteger(value)) this.unit.set(value as ProductUnit);
  }

  protected onPriceInput(event: Event): void {
    this.pricePerUnit.set((event.target as HTMLInputElement).value);
  }

  protected onMinWeightInput(event: Event): void {
    this.minWeightKg.set((event.target as HTMLInputElement).value);
  }

  protected onMaxWeightInput(event: Event): void {
    this.maxWeightKg.set((event.target as HTMLInputElement).value);
  }

  protected onOfferInput(event: Event): void {
    this.offerPercent.set((event.target as HTMLInputElement).value);
  }

  /** Local-only flip of the active flag; it is sent with the next §2.6 save. */
  protected toggleActive(): void {
    this.isActive.update((value) => !value);
  }

  // --- packs (§2.8) --------------------------------------------------------

  protected isPackOn(weightKg: number): boolean {
    return this.packs().includes(weightKg);
  }

  protected togglePack(weightKg: number): void {
    this.packs.update((list) =>
      list.includes(weightKg)
        ? list.filter((weight) => weight !== weightKg)
        : [...list, weightKg].sort((a, b) => a - b),
    );
  }

  /** The API's estimated price for a saved pack, or `null` when not saved yet. */
  protected estimatedPrice(weightKg: number): number | null {
    const option = this.product()?.weightOptions.find((entry) => entry.weightKg === weightKg);
    return option ? option.estimatedPrice : null;
  }

  // --- save: create (§2.5) / edit (§2.6) -----------------------------------

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.isNew()) this.createProduct();
    else this.updateProduct();
  }

  private createProduct(): void {
    if (this.saving()) return;
    const error = this.validateCommon();
    if (error) {
      this.showToast('err', error);
      return;
    }
    const categoryId = this.categoryId();
    if (categoryId === null) return;
    if (this.isWeighed() && this.packs().length === 0) {
      this.showToast('err', 'اختار باكيت وزن واحد على الأقل للمنتج الموزون.');
      return;
    }

    const request: CreateProductRequest = {
      categoryId,
      nameAr: this.nameAr().trim(),
      nameEn: this.nameEn().trim() || null,
      description: this.description().trim() || null,
      imageUrl: this.imageUrl().trim() || null,
      pricingType: this.pricingType(),
      unit: this.unit(),
      pricePerUnit: Number.parseFloat(this.pricePerUnit()),
      weightKgOptions: this.isWeighed() ? [...this.packs()] : [],
    };

    this.saving.set(true);
    this.catalog
      .createProduct(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.saving.set(false);
          this.showToast('ok', outcome.message);
          // Land on the edit screen so featured/offer can be set next.
          void this.router.navigate(['/catalog/products', outcome.product.id], {
            replaceUrl: true,
          });
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.showToast('err', this.describe(error));
        },
      });
  }

  private updateProduct(): void {
    if (this.saving()) return;
    const id = this.productId();
    if (id === null) return;
    const error = this.validateCommon();
    if (error) {
      this.showToast('err', error);
      return;
    }
    const boundError = this.validateBounds();
    if (boundError) {
      this.showToast('err', boundError);
      return;
    }

    const request: UpdateProductRequest = {
      nameAr: this.nameAr().trim(),
      nameEn: this.nameEn().trim() || null,
      description: this.description().trim() || null,
      imageUrl: this.imageUrl().trim() || null,
      unit: this.unit(),
      pricePerUnit: Number.parseFloat(this.pricePerUnit()),
      isActive: this.isActive(),
      minWeightKg: this.isWeighed() ? this.parseOptional(this.minWeightKg()) : null,
      maxWeightKg: this.isWeighed() ? this.parseOptional(this.maxWeightKg()) : null,
    };

    this.saving.set(true);
    this.catalog
      .updateProduct(id, request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.saving.set(false);
          this.replaceProduct(outcome.product);
          this.showToast('ok', outcome.message);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.showToast('err', this.describe(error));
        },
      });
  }

  private validateCommon(): string | null {
    if (this.isNew() && this.categoryId() === null) return 'اختر قسم للمنتج.';
    if (!this.nameAr().trim()) return 'اسم المنتج بالعربي مطلوب.';
    const price = Number.parseFloat(this.pricePerUnit());
    if (!Number.isFinite(price) || price <= 0) return 'سعر الوحدة لازم يكون رقم أكبر من صفر.';
    const imageUrl = this.imageUrl().trim();
    if (imageUrl && !isAbsoluteHttpUrl(imageUrl)) {
      return 'رابط الصورة لازم يكون رابط كامل يبدأ بـ http أو https.';
    }
    return null;
  }

  /** Min/max only apply to a weighed product (§2.6). */
  private validateBounds(): string | null {
    if (!this.isWeighed()) return null;
    const min = this.parseOptional(this.minWeightKg());
    const max = this.parseOptional(this.maxWeightKg());
    if (min !== null && min <= 0) return 'أقل وزن لازم يكون رقم أكبر من صفر.';
    if (max !== null && max <= 0) return 'أكبر وزن لازم يكون رقم أكبر من صفر.';
    if (min !== null && max !== null && min > max) return 'أقل وزن لازم يكون أصغر من أو يساوي أكبر وزن.';
    return null;
  }

  private parseOptional(value: string): number | null {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number.parseFloat(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }

  // --- packs save (§2.8) ---------------------------------------------------

  protected savePacks(): void {
    const id = this.productId();
    if (id === null || this.busy()) return;
    if (this.packs().length === 0) {
      this.showToast('err', 'اختار باكيت وزن واحد على الأقل.');
      return;
    }
    this.busy.set(true);
    this.catalog
      .setWeightOptions(id, [...this.packs()])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.busy.set(false);
          this.replaceProduct(outcome.product);
          this.showToast('ok', outcome.message);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.showToast('err', this.describe(error));
        },
      });
  }

  // --- availability (§2.7) -------------------------------------------------

  protected toggleAvailability(): void {
    const current = this.product();
    if (!current || this.busy()) return;
    const next = !current.isAvailable;
    this.product.set({ ...current, isAvailable: next });
    this.catalog
      .setAvailability(current.id, next)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.replaceProduct(outcome.product);
          this.showToast('ok', outcome.message);
        },
        error: (error: unknown) => {
          this.product.set(current);
          this.showToast('err', this.describe(error));
        },
      });
  }

  // --- featured (§2.14) ----------------------------------------------------

  protected toggleFeatured(): void {
    const current = this.product();
    if (!current || this.busy()) return;
    this.run((id) => this.catalog.setFeatured(id, !current.isFeatured));
  }

  // --- offer (§2.15) -------------------------------------------------------

  protected applyOffer(): void {
    const current = this.product();
    if (!current || this.busy()) return;
    const percent = Number.parseFloat(this.offerPercent());
    if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
      this.showToast('err', 'نسبة الخصم لازم تكون رقم أكبر من صفر وأقل من أو يساوي ١٠٠.');
      return;
    }
    this.run((id) => this.catalog.setOffer(id, percent));
  }

  protected clearOffer(): void {
    const current = this.product();
    if (!current || this.busy()) return;
    this.run((id) => this.catalog.setOffer(id, null));
  }

  // --- misc ----------------------------------------------------------------

  protected dismissToast(): void {
    clearTimeout(this.toastTimer);
    this.toast.set(null);
  }

  protected retry(): void {
    const id = this.productId();
    if (id !== null) this.loadProduct(id);
  }

  // --- internals -----------------------------------------------------------

  private loadCategories(): void {
    // Only active categories: §2.5 refuses to add a product to a stopped one.
    this.catalog
      .listCategories({ page: 1, pageSize: 100, includeInactive: false })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.categories.set(data?.items ?? []),
        error: () => this.categories.set([]),
      });
  }

  private loadProduct(id: number): void {
    this.loading.set(true);
    this.errorText.set(null);
    this.product.set(null);
    this.catalog
      .getProduct(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (product) => {
          this.product.set(product);
          this.fillFrom(product);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.errorText.set(this.describe(error));
        },
      });
  }

  private fillFrom(product: ProductDto): void {
    this.nameAr.set(product.nameAr);
    this.nameEn.set(product.nameEn ?? '');
    this.description.set(product.description ?? '');
    this.imageUrl.set(product.imageUrl ?? '');
    this.categoryId.set(product.categoryId);
    this.pricingType.set(product.pricingType);
    this.unit.set(product.unit);
    this.pricePerUnit.set(String(product.pricePerUnit));
    this.isActive.set(product.isActive);
    this.minWeightKg.set(product.minWeightKg !== null ? String(product.minWeightKg) : '');
    this.maxWeightKg.set(product.maxWeightKg !== null ? String(product.maxWeightKg) : '');
    this.packs.set(product.weightOptions.map((option) => option.weightKg).sort((a, b) => a - b));
    this.offerPercent.set(product.discountPercent !== null ? String(product.discountPercent) : '');
  }

  /** Runs a product write, replaces the product with the API's snapshot and toasts. */
  private run(factory: (id: number) => Observable<AdminProductOutcome>): void {
    const id = this.productId();
    if (id === null) return;
    this.busy.set(true);
    factory(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome: AdminProductOutcome) => {
          this.busy.set(false);
          this.replaceProduct(outcome.product);
          this.showToast('ok', outcome.message);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.showToast('err', this.describe(error));
        },
      });
  }

  private replaceProduct(updated: ProductDto): void {
    this.product.set(updated);
    this.offerPercent.set(updated.discountPercent !== null ? String(updated.discountPercent) : '');
  }

  private categoryNameFromList(): string {
    const id = this.categoryId();
    const match = this.categories().find((category) => category.id === id);
    return match?.nameAr ?? '';
  }

  private showToast(kind: Toast['kind'], text: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ kind, text });
    this.toastTimer = setTimeout(() => this.toast.set(null), TOAST_MS);
  }

  /** The API's own Arabic explanation, else plain-Arabic guidance. */
  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
