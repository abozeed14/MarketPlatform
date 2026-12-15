import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import {
  BadgePercent,
  CircleCheck,
  LucideAngularModule,
  Package,
  PackagePlus,
  Pencil,
  RefreshCw,
  Search,
  Star,
  TriangleAlert,
  X,
} from 'lucide-angular';
import { interval } from 'rxjs';
import {
  AdminCatalogService,
  CategoryDto,
  ProductDto,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount, formatPricePerUnit } from '@shared/utils';
import { PRICING_TYPE_LABEL } from './admin-catalog-labels';

/** The API's default page size (§2.3) — 30 per page. */
const PAGE_SIZE = 30;
/** Background refresh cadence; only updates the list in place. */
const AUTO_REFRESH_MS = 30_000;
const TOAST_MS = 5000;

interface Toast {
  readonly kind: 'ok' | 'err';
  readonly text: string;
}

/** The quick offer editor: the product and the percent being typed. */
interface OfferDialog {
  readonly product: ProductDto;
  readonly percent: string;
}

/**
 * Products list (`/catalog/products`) — `GET /api/v1/catalog/products` (§2.3)
 * with `includeUnavailable=true`, plus the availability toggle §2.7 and the
 * featured §2.14 / offer §2.15 quick actions.
 *
 * The availability switch is the dashboard's most-used control, so it is a
 * full-width, oversized switch with an unmistakable on/off label — flipping it
 * updates the row in place (optimistically, then reconciled with the API's
 * returned product) and toasts the API's own `message`. Nothing is computed
 * here: prices, discount and the availability flag all come from the response.
 */
@Component({
  selector: 'mp-products-page',
  imports: [RouterLink, LucideAngularModule],
  providers: [
    provideIcons({
      BadgePercent,
      CircleCheck,
      Package,
      PackagePlus,
      Pencil,
      RefreshCw,
      Search,
      Star,
      TriangleAlert,
      X,
    }),
  ],
  templateUrl: './products-page.html',
  styleUrl: './products-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductsPage {
  private readonly catalog = inject(AdminCatalogService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly pricingTypeLabel = PRICING_TYPE_LABEL;

  /** Exposed so the template only formats values the API returned. */
  protected readonly formatAmount = formatAmount;
  protected readonly formatPricePerUnit = formatPricePerUnit;

  protected readonly data = signal<ProductDto[]>([]);
  protected readonly categories = signal<readonly CategoryDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly totalPages = signal(0);
  protected readonly totalCount = signal(0);
  protected readonly categoryFilter = signal<number | null>(null);
  protected readonly searchBox = signal('');
  protected readonly searchText = signal('');
  protected readonly busy = signal(false);
  protected readonly toast = signal<Toast | null>(null);
  protected readonly offerDialog = signal<OfferDialog | null>(null);
  /** Products whose availability switch has a request in flight. */
  private readonly pending = signal<ReadonlySet<number>>(new Set<number>());

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly hasFilters = computed(
    () => this.categoryFilter() !== null || this.searchText() !== '',
  );

  constructor() {
    this.loadCategories();
    this.load(1);
    interval(AUTO_REFRESH_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.load(this.page(), true));
    this.destroyRef.onDestroy(() => clearTimeout(this.toastTimer));
  }

  protected isPending(id: number): boolean {
    return this.pending().has(id);
  }

  /** The per-unit price to show: the API's discounted price when there is an offer. */
  protected displayPrice(product: ProductDto): number {
    return product.discountedPrice ?? product.pricePerUnit;
  }

  protected hasOffer(product: ProductDto): boolean {
    return product.discountPercent !== null && product.discountedPrice !== null;
  }

  /** `خصم ١٥٪`, or blank when the product carries no offer. */
  protected offerBadge(product: ProductDto): string {
    return product.discountPercent !== null ? `خصم ${formatAmount(product.discountPercent)}٪` : '';
  }

  // --- filters -------------------------------------------------------------

  protected onSearchInput(event: Event): void {
    this.searchBox.set((event.target as HTMLInputElement).value);
  }

  protected onSearchSubmit(event: Event): void {
    event.preventDefault();
    this.searchText.set(this.searchBox().trim());
    this.load(1);
  }

  protected clearSearch(): void {
    this.searchBox.set('');
    if (this.searchText() === '') return;
    this.searchText.set('');
    this.load(1);
  }

  protected onCategoryChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.categoryFilter.set(value ? Number.parseInt(value, 10) : null);
    this.load(1);
  }

  protected refresh(): void {
    this.load(this.page());
  }

  protected goToPage(page: number): void {
    const last = Math.max(this.totalPages(), 1);
    if (page < 1 || page > last || page === this.page()) return;
    this.load(page);
  }

  // --- availability (§2.7) -------------------------------------------------

  protected toggleAvailability(product: ProductDto): void {
    if (this.isPending(product.id)) return;
    const next = !product.isAvailable;
    // Reflect the flip at once, then reconcile with the API's returned product.
    this.replaceProduct({ ...product, isAvailable: next });
    this.markPending(product.id, true);
    this.catalog
      .setAvailability(product.id, next)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.markPending(product.id, false);
          this.replaceProduct(outcome.product);
          this.showToast('ok', outcome.message);
        },
        error: (error: unknown) => {
          this.markPending(product.id, false);
          this.replaceProduct(product);
          this.showToast('err', this.describe(error));
        },
      });
  }

  // --- featured (§2.14) ----------------------------------------------------

  protected toggleFeatured(product: ProductDto): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.catalog
      .setFeatured(product.id, !product.isFeatured)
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

  // --- offer (§2.15) -------------------------------------------------------

  protected openOffer(product: ProductDto): void {
    this.offerDialog.set({
      product,
      percent: product.discountPercent !== null ? String(product.discountPercent) : '',
    });
  }

  protected onOfferInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.offerDialog.update((dialog) => (dialog ? { ...dialog, percent: value } : dialog));
  }

  protected closeOffer(): void {
    this.offerDialog.set(null);
  }

  protected saveOffer(event: Event): void {
    event.preventDefault();
    const dialog = this.offerDialog();
    if (!dialog || this.busy()) return;

    const percent = Number.parseFloat(dialog.percent);
    if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
      this.showToast('err', 'نسبة الخصم لازم تكون رقم أكبر من صفر وأقل من أو يساوي ١٠٠.');
      return;
    }
    this.applyOffer(dialog.product, percent);
  }

  protected clearOffer(): void {
    const dialog = this.offerDialog();
    if (!dialog || this.busy()) return;
    this.applyOffer(dialog.product, null);
  }

  private applyOffer(product: ProductDto, discountPercent: number | null): void {
    this.busy.set(true);
    this.catalog
      .setOffer(product.id, discountPercent)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.busy.set(false);
          this.offerDialog.set(null);
          this.replaceProduct(outcome.product);
          this.showToast('ok', outcome.message);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.showToast('err', this.describe(error));
        },
      });
  }

  // --- modal / toast -------------------------------------------------------

  protected dismissToast(): void {
    clearTimeout(this.toastTimer);
    this.toast.set(null);
  }

  // --- internals -----------------------------------------------------------

  private loadCategories(): void {
    this.catalog
      .listCategories({ page: 1, pageSize: 100, includeInactive: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.categories.set(data?.items ?? []),
        error: () => this.categories.set([]),
      });
  }

  private load(page: number, silent = false): void {
    if (silent && this.loading()) return;
    if (!silent) {
      this.loading.set(true);
      this.errorText.set(null);
    }
    this.catalog
      .listProducts({
        page,
        pageSize: PAGE_SIZE,
        categoryId: this.categoryFilter() ?? undefined,
        search: this.searchText() || undefined,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.data.set(data?.items ?? []);
          this.page.set(data?.page ?? page);
          this.totalPages.set(data?.totalPages ?? 0);
          this.totalCount.set(data?.totalCount ?? 0);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          if (silent) return;
          this.data.set([]);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /** Swaps one product in the current page so an action reflects at once. */
  private replaceProduct(updated: ProductDto): void {
    this.data.update((items) =>
      items.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  private markPending(id: number, on: boolean): void {
    this.pending.update((set) => {
      const next = new Set(set);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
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
