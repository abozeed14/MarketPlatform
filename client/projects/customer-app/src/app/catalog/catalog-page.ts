import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '@shared/auth';
import { ApiError, CatalogService, CartService, ProductDto } from '@shared/data-access';
import {
  GuestPhonePrompt,
  ProductGrid,
  ProductLineSnapshot,
  ProductPickChange,
  ProductQuantityChange,
  provideIcons,
} from '@shared/ui';
import { formatAmount } from '@shared/utils';
import { LucideAngularModule, Search } from 'lucide-angular';
import { AddToCartService } from '../cart/add-to-cart.service';

const PAGE_SIZE = 30;

/**
 * Catalog (`/products`) — the browsable list, filtered by category
 * (`?category=<id>`, from the categories page) and by search (`?search=<term>`),
 * paginated 30 per page (`?page=<n>`). Title/count follow the prototype.
 *
 * The card steppers add to the real server cart (keyed by the customer's token
 * or a remembered guest phone), so quantities and chosen pack weights are the
 * server's truth.
 */
@Component({
  selector: 'mp-catalog-page',
  imports: [ProductGrid, GuestPhonePrompt, LucideAngularModule],
  providers: [provideIcons({ Search })],
  templateUrl: './catalog-page.html',
  styleUrl: './catalog-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogPage {
  private readonly catalog = inject(CatalogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  protected readonly addToCart = inject(AddToCartService);

  protected readonly products = signal<readonly ProductDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The shopper's remembered weight/price choice per card. */
  protected readonly picks = this.addToCart.picks;
  /** The cart's lines per product — drives each card's stepper quantity. */
  protected readonly lines = computed<Record<number, readonly ProductLineSnapshot[]>>(() => {
    const map: Record<number, ProductLineSnapshot[]> = {};
    for (const item of this.cart.cart().items) {
      (map[item.productId] ??= []).push({
        weightKg: item.weightKg,
        quantity: item.quantity,
        selectionMode: item.selectionMode,
        selectionUnitValue: item.selectionUnitValue,
      });
    }
    return map;
  });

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

    if (this.auth.role() === 'Customer' || this.cart.guestPhone() !== null) {
      this.cart
        .load()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  /**
   * The card's stepper acts on the selection it carries: a fixed product is a
   * piece line, while a weighed one is the exact kg or EGP amount chosen (a
   * preset and a custom amount stay independent lines). The server records the
   * selection and recomputes weight/estimate — nothing is derived here.
   */
  protected onQuantity(change: ProductQuantityChange): void {
    this.addToCart.setQuantity(change.productId, change.quantity, {
      mode: change.selectionMode,
      unitValue: change.selectionUnitValue,
    });
  }

  /** Remembers a card's weight/price choice so it survives navigating away. */
  protected onPickChange(change: ProductPickChange): void {
    this.addToCart.setPick(change.productId, change.pick);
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
