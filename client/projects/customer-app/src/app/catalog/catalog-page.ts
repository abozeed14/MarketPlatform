import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiError, CatalogService, ProductDto } from '@shared/data-access';
import { ProductGrid, ProductQuantityChange, ProductWeightChange } from '@shared/ui';
import { formatAmount } from '@shared/utils';

const PAGE_SIZE = 30;

/**
 * Catalog (`/products`) — the browsable list, filtered by the header's
 * categories dropdown (`?category=<id>`) and by search (`?search=<term>`),
 * paginated 30 per page (`?page=<n>`). Title/count follow the prototype.
 *
 * Quantity / weight selection stays local (no cart in this phase).
 */
@Component({
  selector: 'mp-catalog-page',
  imports: [ProductGrid],
  templateUrl: './catalog-page.html',
  styleUrl: './catalog-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogPage {
  private readonly catalog = inject(CatalogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly products = signal<readonly ProductDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly quantities = signal<Record<number, number>>({});
  protected readonly selectedWeights = signal<Record<number, number | null>>({});

  protected readonly page = signal(1);
  protected readonly totalPages = signal(1);
  private readonly totalCount = signal(0);
  private readonly categoryId = signal<number | null>(null);
  private readonly search = signal('');

  protected readonly categories = this.catalog.categories;

  protected readonly title = computed(() => {
    const search = this.search();
    if (search) return `نتائج البحث عن «${search}»`;
    const id = this.categoryId();
    if (id === null) return 'كل المنتجات';
    return this.categories().find((category) => category.id === id)?.nameAr ?? 'كل المنتجات';
  });

  protected readonly countText = computed(() => {
    const total = this.totalCount();
    return total ? `${formatAmount(total)} منتج · إضافة بضغطة واحدة` : '';
  });

  protected readonly canPrev = computed(() => this.page() > 1);
  protected readonly canNext = computed(() => this.page() < this.totalPages());
  protected readonly pageLabel = computed(
    () => `صفحة ${formatAmount(this.page())} من ${formatAmount(Math.max(this.totalPages(), 1))}`,
  );

  constructor() {
    // Categories back the title when a category filter is active.
    this.catalog
      .loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const category = params.get('category');
      const rawPage = Number(params.get('page') ?? '1');
      this.categoryId.set(category ? Number(category) : null);
      this.search.set((params.get('search') ?? '').trim());
      this.page.set(Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1);
      this.load();
    });
  }

  protected onQuantity(change: ProductQuantityChange): void {
    this.quantities.update((map) => ({ ...map, [change.productId]: change.quantity }));
  }

  protected onWeight(change: ProductWeightChange): void {
    this.selectedWeights.update((map) => ({ ...map, [change.productId]: change.weightKg }));
  }

  protected openProduct(product: ProductDto): void {
    void this.router.navigate(['/product', product.id]);
  }

  protected goToPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  protected clearFilters(): void {
    void this.router.navigate(['/products']);
  }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.catalog
      .getProducts({
        page: this.page(),
        pageSize: PAGE_SIZE,
        categoryId: this.categoryId() ?? undefined,
        search: this.search() || undefined,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.products.set(page?.items ?? []);
          this.totalCount.set(page?.totalCount ?? 0);
          this.totalPages.set(page?.totalPages ?? 1);
          this.loading.set(false);
        },
        error: (error: ApiError) => {
          this.error.set(error?.message || 'معرفناش نحمّل المنتجات دلوقتي. حاول تاني.');
          this.products.set([]);
          this.totalCount.set(0);
          this.totalPages.set(1);
          this.loading.set(false);
        },
      });
  }
}
