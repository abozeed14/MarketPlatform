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
import { AuthService } from '@shared/auth';
import {
  ApiError,
  CatalogService,
  CartService,
  PricingType,
  ProductDto,
} from '@shared/data-access';
import {
  CustomAmountSheet,
  CustomAmountSelection,
  GuestPhonePrompt,
  HeroCarousel,
  HeroSlide,
  ProductGrid,
  ProductQuantityChange,
  ProductRail,
  ProductWeightChange,
} from '@shared/ui';
import { formatAmount } from '@shared/utils';
import { Observable, catchError, of } from 'rxjs';
import { AddToCartService } from '../cart/add-to-cart.service';

const PAGE_SIZE = 30;
/** Client caps for the home rails — never surfaced to customers. */
const FEATURED_LIMIT = 30;
const MOST_REQUESTED_LIMIT = 20;
const OFFERS_LIMIT = 30;

/**
 * Home (`/`) — hero carousel + the three product rails (featured,
 * most-requested, offers) + the "كل المنتجات" grid. Everything comes from the
 * real catalog API; a rail whose list is empty is hidden entirely. The card
 * steppers add to the real server cart (keyed by the customer's token or a
 * remembered guest phone), so quantities and chosen pack weights are the
 * server's truth; tapping a card opens the product details.
 */
@Component({
  selector: 'mp-home-page',
  imports: [
    RouterLink,
    HeroCarousel,
    ProductGrid,
    ProductRail,
    CustomAmountSheet,
    GuestPhonePrompt,
  ],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  private readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  protected readonly addToCart = inject(AddToCartService);

  private readonly productsSection = viewChild<ElementRef<HTMLElement>>('productsSection');

  /**
   * Marketing copy from the approved prototype (not product data). Each slide
   * carries a real photo (market aisles / categories only — no product
   * close-ups) that the carousel paints behind the text.
   */
  protected readonly slides: readonly HeroSlide[] = [
    {
      id: 'variety',
      title: 'كل اللي بيتك محتاجه، في مكان واحد',
      text: 'تشكيلة واسعة من كل الأقسام — اختار براحتك واطلب في دقايق.',
      imageUrl: 'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?w=1200&q=80',
      features: ['توصيل سريع ٣٠–٤٥ دقيقة', 'توصيل مجاني فوق ٥٠٠ ج.م', 'كاش عند الاستلام'],
      ctaLabel: 'ابدأ الطلب دلوقتي',
      ariaLabel: 'الشريحة الأولى: تنوع المنتجات',
    },
    {
      id: 'scheduled',
      title: 'توصيل ٢٤ ساعة… على المعاد اللي تختاره',
      text: 'بنغطي كل مناطق التوصيل: فوري يوصل في ٣٠–٤٥ دقيقة، أو أوردر مجدول في فترة ساعتين من ١٢ لـ ٨ — في الوقت اللي يناسبك بالظبط.',
      imageUrl:
        'https://images.pexels.com/photos/7363190/pexels-photo-7363190.jpeg?auto=compress&cs=tinysrgb&w=1200',
      ctaLabel: 'ابدأ الطلب دلوقتي',
      ariaLabel: 'الشريحة الثانية: سرعة التوصيل والطلب المجدول',
    },
    {
      id: 'weekly',
      title: 'طلباتك الأسبوعية؟ خلّصها بضغطة',
      text: 'أعد طلب المنتجات اللي بتجيبها كل أسبوع في ثواني، ووفّر وقتك وفلوسك مع عروض وخصومات جديدة كل أسبوع.',
      imageUrl: 'https://images.unsplash.com/photo-1534723452862-4c874018d66d?w=1200&q=80',
      ctaLabel: 'ابدأ الطلب دلوقتي',
      ariaLabel: 'الشريحة الثالثة: إعادة الطلب والعروض الأسبوعية',
    },
    {
      id: 'bakery',
      title: 'مخبوزات طازجة كل صباح',
      text: 'عيش ومخبوزات طازجة توصلك مع طلبك، وكاش عند الاستلام.',
      imageUrl: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=1200&q=80',
      ctaLabel: 'ابدأ الطلب دلوقتي',
      ariaLabel: 'الشريحة الرابعة: المخبوزات الطازجة',
    },
    {
      id: 'dairy',
      title: 'ألبان وأجبان لبيتك كل صباح',
      text: 'لبن وجبن ومنتجات ألبان طازجة من قسم الألبان والأجبان.',
      imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=1200&q=80',
      ctaLabel: 'ابدأ الطلب دلوقتي',
      ariaLabel: 'الشريحة الخامسة: الألبان والأجبان',
    },
  ];

  protected readonly products = signal<readonly ProductDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Server-truth cart quantities and chosen pack weights, per product. */
  protected readonly quantities = this.cart.quantitiesByProduct;
  protected readonly selectedWeights = this.cart.displayWeights;

  /** Rail data — an empty list hides the corresponding rail. */
  protected readonly featured = signal<readonly ProductDto[]>([]);
  protected readonly mostRequested = signal<readonly ProductDto[]>([]);
  protected readonly offers = signal<readonly ProductDto[]>([]);

  /** The product whose custom-amount control is open, or `null` when closed. */
  protected readonly customAmountProduct = signal<ProductDto | null>(null);

  private readonly totalCount = signal(0);
  protected readonly countText = computed(() => {
    const total = this.totalCount();
    return total ? `${formatAmount(total)} منتج · إضافة بضغطة واحدة` : '';
  });

  constructor() {
    this.load();
    this.loadRails();
    if (this.auth.role() === 'Customer' || this.cart.guestPhone() !== null) {
      this.cart
        .load()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  protected onCta(): void {
    this.productsSection()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected onQuantity(change: ProductQuantityChange): void {
    this.addToCart.setQuantity(change.productId, change.quantity, this.weightFor(change.productId));
  }

  protected onWeight(change: ProductWeightChange): void {
    this.addToCart.chooseWeight(change.productId, change.weightKg);
  }

  /** Opens the custom-amount control for a weighed card. */
  protected onCustomAmount(product: ProductDto): void {
    this.customAmountProduct.set(product);
  }

  protected closeCustomAmount(): void {
    this.customAmountProduct.set(null);
  }

  /** Adds the weight chosen in the control as its own cart line and closes it. */
  protected onCustomAdded(selection: CustomAmountSelection): void {
    this.addToCart.addWeighedLine(selection.productId, selection.weightKg);
    this.customAmountProduct.set(null);
  }

  /** The pack weight for a weighed product's add, or `null` for a fixed one. */
  private weightFor(productId: number): number | null {
    const product = this.findProduct(productId);
    return product?.pricingType === PricingType.Weighed
      ? this.cart.displayWeights()[productId] ?? null
      : null;
  }

  private findProduct(productId: number): ProductDto | undefined {
    return (
      this.products().find((item) => item.id === productId) ??
      this.featured().find((item) => item.id === productId) ??
      this.mostRequested().find((item) => item.id === productId) ??
      this.offers().find((item) => item.id === productId)
    );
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
