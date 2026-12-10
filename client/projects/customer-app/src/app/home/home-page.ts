import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { ApiError, CatalogService, ProductDto } from '@shared/data-access';
import {
  HeroCarousel,
  HeroSlide,
  ProductGrid,
  ProductQuantityChange,
  ProductRail,
  ProductWeightChange,
} from '@shared/ui';
import { formatAmount } from '@shared/utils';
import { Observable, catchError, of } from 'rxjs';

const PAGE_SIZE = 30;
/** Client caps for the home rails — never surfaced to customers. */
const FEATURED_LIMIT = 30;
const MOST_REQUESTED_LIMIT = 20;
const OFFERS_LIMIT = 30;

/**
 * Home (`/`) — hero carousel + the three product rails (featured,
 * most-requested, offers) + the "كل المنتجات" grid. Everything comes from the
 * real catalog API; a rail whose list is empty is hidden entirely. Quantity /
 * weight selection is local UI state only (this phase builds no cart); tapping
 * a card opens the product details.
 */
@Component({
  selector: 'mp-home-page',
  imports: [RouterLink, HeroCarousel, ProductGrid, ProductRail],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  private readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  private readonly productsSection = viewChild<ElementRef<HTMLElement>>('productsSection');

  /** Marketing copy from the approved prototype (not product data). */
  protected readonly slides: readonly HeroSlide[] = [
    {
      id: 'variety',
      title: 'كل اللي بيتك محتاجه، في مكان واحد',
      text: 'تشكيلة واسعة من كل الأقسام — اختار براحتك واطلب في دقايق.',
      features: ['توصيل سريع ٣٠–٤٥ دقيقة', 'توصيل مجاني فوق ٥٠٠ ج.م', 'كاش عند الاستلام'],
      ctaLabel: 'ابدأ الطلب دلوقتي',
      ariaLabel: 'الشريحة الأولى: تنوع المنتجات',
    },
    {
      id: 'scheduled',
      title: 'توصيل ٢٤ ساعة… على المعاد اللي تختاره',
      text: 'بنغطي كل مناطق التوصيل: فوري يوصل في ٣٠–٤٥ دقيقة، أو أوردر مجدول في فترة ساعتين من ١٢ لـ ٨ — في الوقت اللي يناسبك بالظبط.',
      ctaLabel: 'ابدأ الطلب دلوقتي',
      ariaLabel: 'الشريحة الثانية: سرعة التوصيل والطلب المجدول',
    },
    {
      id: 'weekly',
      title: 'طلباتك الأسبوعية؟ خلّصها بضغطة',
      text: 'أعد طلب المنتجات اللي بتجيبها كل أسبوع في ثواني، ووفّر وقتك وفلوسك مع عروض وخصومات جديدة كل أسبوع.',
      ctaLabel: 'ابدأ الطلب دلوقتي',
      ariaLabel: 'الشريحة الثالثة: إعادة الطلب والعروض الأسبوعية',
    },
  ];

  protected readonly products = signal<readonly ProductDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly quantities = signal<Record<number, number>>({});
  protected readonly selectedWeights = signal<Record<number, number | null>>({});

  /** Rail data — an empty list hides the corresponding rail. */
  protected readonly featured = signal<readonly ProductDto[]>([]);
  protected readonly mostRequested = signal<readonly ProductDto[]>([]);
  protected readonly offers = signal<readonly ProductDto[]>([]);

  private readonly totalCount = signal(0);
  protected readonly countText = computed(() => {
    const total = this.totalCount();
    return total ? `${formatAmount(total)} منتج · إضافة بضغطة واحدة` : '';
  });

  constructor() {
    this.load();
    this.loadRails();
  }

  protected onCta(): void {
    this.productsSection()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.catalog
      .getProducts({ page: 1, pageSize: PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.products.set(page?.items ?? []);
          this.totalCount.set(page?.totalCount ?? 0);
          this.loading.set(false);
        },
        error: (error: ApiError) => {
          this.error.set(error?.message || 'معرفناش نحمّل المنتجات دلوقتي. حاول تاني.');
          this.products.set([]);
          this.totalCount.set(0);
          this.loading.set(false);
        },
      });
  }

  /**
   * Loads the three rails independently: a failed or empty rail simply renders
   * nothing (no empty section, no error banner — the grid owns the page error).
   */
  private loadRails(): void {
    this.loadRail(this.catalog.getFeaturedProducts(FEATURED_LIMIT), this.featured);
    this.loadRail(this.catalog.getMostRequestedProducts(MOST_REQUESTED_LIMIT), this.mostRequested);
    this.loadRail(this.catalog.getOfferProducts(OFFERS_LIMIT), this.offers);
  }

  private loadRail(
    request: Observable<ProductDto[]>,
    target: { set(value: readonly ProductDto[]): void },
  ): void {
    request
      .pipe(
        catchError(() => of<ProductDto[]>([])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((items) => target.set(items));
  }
}
