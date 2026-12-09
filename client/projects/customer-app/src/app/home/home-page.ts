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
  ProductWeightChange,
} from '@shared/ui';
import { formatAmount } from '@shared/utils';

const PAGE_SIZE = 30;

/**
 * Home (`/`) — hero carousel + the "كل المنتجات" grid. Products come from the
 * real catalog API (first page). Quantity / weight selection is local UI state
 * only (this phase builds no cart); tapping a card opens the product details.
 *
 * The prototype's three product rails (featured / most-requested / offers) are
 * intentionally omitted: the API exposes no such endpoints and `ProductDto` has
 * no discount field. See the phase report.
 */
@Component({
  selector: 'mp-home-page',
  imports: [RouterLink, HeroCarousel, ProductGrid],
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

  private readonly totalCount = signal(0);
  protected readonly countText = computed(() => {
    const total = this.totalCount();
    return total ? `${formatAmount(total)} منتج · إضافة بضغطة واحدة` : '';
  });

  constructor() {
    this.load();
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
}
