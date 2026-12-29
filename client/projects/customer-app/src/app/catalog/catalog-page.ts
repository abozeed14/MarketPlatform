import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '@shared/auth';
import {
  ApiError,
  CatalogService,
  CartService,
  PricingType,
  ProductDto,
  ProductSort,
} from '@shared/data-access';
import {
  GuestPhonePrompt,
  ProductGrid,
  ProductLineSnapshot,
  ProductPickChange,
  ProductQuantityChange,
  provideIcons,
} from '@shared/ui';
import { formatAmount } from '@shared/utils';
import { Check, ChevronDown, LucideAngularModule, Search, X } from 'lucide-angular';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { AddToCartService } from '../cart/add-to-cart.service';
import { CatalogFilterState, CatalogFilterStore, DEFAULT_CATALOG_FILTERS } from './catalog-filter.store';

const PAGE_SIZE = 30;
/** Wait after the last keystroke before the grid is re-queried. */
const DEBOUNCE_MS = 250;
/** A search term shorter than this is treated as "no search". */
const MIN_QUERY_LENGTH = 2;

/**
 * Catalog (`/products`) — the browsable list, filtered by category
 * (`?category=<id>`, from the categories page) and paginated 30 per page
 * (`?page=<n>`).
 *
 * On a category page the grid is narrowed **in place** (no reload, no route
 * change) by the search field («ابحث في {القسم}») and the filter chips: sort
 * (الأكثر طلبًا default / السعر من الأقل / السعر من الأعلى), المتاح بس, and the
 * قطعة/بالوزن segmented type. Every keystroke is debounced 250ms, and the
 * current term + chips are kept per category for the session, so opening a
 * product and coming back restores exactly what the shopper had. All matching
 * and ordering happen on the server — nothing is filtered here. A global search
 * handed in via `?q=` (the search screen's "see all results") runs through the
 * global search endpoint.
 *
 * The card steppers add to the real server cart (keyed by the customer's token
 * or a remembered guest phone), so quantities and chosen pack weights are the
 * server's truth.
 */
@Component({
  selector: 'mp-catalog-page',
  imports: [ProductGrid, GuestPhonePrompt, LucideAngularModule],
  providers: [provideIcons({ Search, X, ChevronDown, Check })],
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
  private readonly filters = inject(CatalogFilterStore);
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

  /** The committed (debounced) in-category search term. */
  protected readonly search = signal('');
  protected readonly sort = signal(ProductSort.Popular);
  protected readonly availableOnly = signal(false);
  protected readonly pricingType = signal<PricingType | null>(null);

  /** Raw keystrokes — debounced in the pipeline before they become a search. */
  private readonly typed$ = new Subject<string>();

  protected readonly categories = this.catalog.categories;

  /** The active category's name, or `''` on the all-products view. */
  protected readonly categoryName = computed(() => {
    const id = this.categoryId();
    if (id === null) return '';
    return this.categories().find((category) => category.id === id)?.nameAr ?? '';
  });

  protected readonly hasCategory = computed(() => this.categoryId() !== null);

  protected readonly title = computed(() => {
    if (this.categoryId() !== null) return this.categoryName() || 'كل المنتجات';
    const term = this.search();
    return term ? `نتائج البحث عن «${term}»` : 'كل المنتجات';
  });

  protected readonly searchPlaceholder = computed(() => {
    const name = this.categoryName();
    return name ? `ابحث في ${name}` : 'ابحث في كل المنتجات';
  });

  protected readonly countText = computed(() => {
    const total = this.totalCount();
    return total ? `${formatAmount(total)} منتج` : '';
  });

  protected readonly canPrev = computed(() => this.page() > 1);
  protected readonly canNext = computed(() => this.page() < this.totalPages());
  protected readonly pageLabel = computed(
    () => `صفحة ${formatAmount(this.page())} من ${formatAmount(Math.max(this.totalPages(), 1))}`,
  );

  // Template-facing enum values (the wire values are numeric).
  protected readonly sortPopular = ProductSort.Popular;
  protected readonly pieceType = PricingType.Fixed;
  protected readonly weighedType = PricingType.Weighed;

  /** The sort menu's options, in display order. */
  protected readonly sortOptions: readonly { readonly value: ProductSort; readonly label: string }[] =
    [
      { value: ProductSort.Popular, label: 'الأكثر طلبًا' },
      { value: ProductSort.PriceAsc, label: 'السعر من الأقل' },
      { value: ProductSort.PriceDesc, label: 'السعر من الأعلى' },
    ];
  /** Whether the styled sort menu is open (the chip is its trigger). */
  protected readonly sortOpen = signal(false);
  /** The label of the active sort — what the chip shows. */
  protected readonly sortLabel = computed(
    () => this.sortOptions.find((option) => option.value === this.sort())!.label,
  );

  constructor() {
    // Categories back the title and the search placeholder.
    this.catalog
      .loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });

    // Typing → debounce → one search commit (the grid re-queries in place).
    this.typed$
      .pipe(debounceTime(DEBOUNCE_MS), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.applyTerm(value));

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const category = params.get('category');
      const rawPage = Number(params.get('page') ?? '1');
      const urlTerm = (params.get('q') ?? params.get('search') ?? '').trim();
      const nextCategoryId = category ? Number(category) : null;

      const categoryChanged = nextCategoryId !== this.categoryId();
      this.categoryId.set(nextCategoryId);
      this.page.set(Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1);

      if (categoryChanged) {
        // A different category: restore its session search + chips.
        const saved = this.filters.get(this.keyFor(nextCategoryId));
        this.search.set(urlTerm || saved.q);
        this.sort.set(saved.sort);
        this.availableOnly.set(saved.availableOnly);
        this.pricingType.set(saved.pricingType);
      } else if (urlTerm && urlTerm !== this.search()) {
        // A global search handed in on the same view (search screen "see all").
        this.search.set(urlTerm);
      }

      this.save();
      this.load();
    });

    if (this.auth.role() === 'Customer' || this.cart.guestPhone() !== null) {
      this.cart
        .load()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  /** Live keystrokes — debounced in the pipeline, not here. */
  protected onTermInput(event: Event): void {
    this.typed$.next((event.target as HTMLInputElement).value);
  }

  /** Clears the field and restores the full category. */
  protected clearSearch(): void {
    this.typed$.next('');
    if (!this.search()) return;
    this.applyTerm('');
  }

  /** Opens/closes the styled sort menu. */
  protected toggleSort(): void {
    this.sortOpen.update((open) => !open);
  }

  protected closeSort(): void {
    this.sortOpen.set(false);
  }

  /** Applies a sort choice from the menu and closes it. */
  protected chooseSort(value: ProductSort): void {
    this.sortOpen.set(false);
    if (value === this.sort()) return;
    this.sort.set(value);
    this.resetAndReload();
  }

  protected toggleAvailable(event?: Event): void {
    this.availableOnly.update((value) => !value);
    this.resetAndReload();
    this.revealChip(event);
  }

  /** Tapping the active segment deselects it (both types); otherwise selects it. */
  protected setPricingType(type: PricingType, event?: Event): void {
    this.pricingType.update((current) => (current === type ? null : type));
    this.resetAndReload();
    this.revealChip(event);
  }

  /** Keeps a just-tapped chip fully visible inside the single scrolling row. */
  private revealChip(event?: Event): void {
    (event?.currentTarget as HTMLElement | null)?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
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
    // Replace the query string: keep the category + page, drop any `q` handed in
    // (the term is owned by this screen now).
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { category: this.categoryId() ?? undefined, page },
    });
  }

  protected clearFilters(): void {
    const defaults = { ...DEFAULT_CATALOG_FILTERS };
    this.filters.set(this.keyFor(this.categoryId()), defaults);
    this.filters.set(this.keyFor(null), defaults);
    this.search.set('');
    this.sort.set(ProductSort.Popular);
    this.availableOnly.set(false);
    this.pricingType.set(null);
    this.page.set(1);
    if (this.categoryId() !== null) {
      void this.router.navigate(['/products']);
    } else {
      this.load();
    }
  }

  /** Commits a debounced term and re-queries from page 1 (in place). */
  private applyTerm(raw: string): void {
    const term = raw.trim();
    if (term === this.search()) return;
    this.search.set(term);
    this.resetAndReload();
  }

  /** Any chip change restarts the grid at page 1 and re-queries. */
  private resetAndReload(): void {
    this.page.set(1);
    this.save();
    this.load();
  }

  private keyFor(categoryId: number | null): string {
    return categoryId === null ? 'all' : String(categoryId);
  }

  private save(): void {
    const state: CatalogFilterState = {
      q: this.search(),
      sort: this.sort(),
      availableOnly: this.availableOnly(),
      pricingType: this.pricingType(),
    };
    this.filters.set(this.keyFor(this.categoryId()), state);
  }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);

    const term = this.search();
    const categoryId = this.categoryId();
    const globalSearch = categoryId === null && term.length >= MIN_QUERY_LENGTH;

    const request = globalSearch
      ? this.catalog.searchProducts({ q: term, page: this.page(), pageSize: PAGE_SIZE })
      : this.catalog.getProducts({
          page: this.page(),
          pageSize: PAGE_SIZE,
          categoryId: categoryId ?? undefined,
          q: term || undefined,
          sort: this.sort(),
          availableOnly: this.availableOnly() || undefined,
          pricingType: this.pricingType() ?? undefined,
        });

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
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
