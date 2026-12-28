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
import { ChevronLeft, LayoutGrid, LucideAngularModule, Store } from 'lucide-angular';
import { AuthService } from '@shared/auth';
import { CatalogService, CartService, ProductDto } from '@shared/data-access';
import {
  GuestPhonePrompt,
  HeroCarousel,
  HeroSlide,
  ProductLineSnapshot,
  ProductPickChange,
  ProductQuantityChange,
  ProductRail,
  provideIcons,
} from '@shared/ui';
import { Observable, catchError, of } from 'rxjs';
import { AddToCartService } from '../cart/add-to-cart.service';

/** Client caps for the home rails — never surfaced to customers. */
const FEATURED_LIMIT = 30;
const MOST_REQUESTED_LIMIT = 20;
const OFFERS_LIMIT = 30;

/**
 * Home (`/`) — discovery, not a catalog: hero carousel → a horizontal categories
 * strip (each category tappable to its products, peeking at the edge like the
 * rails) → the three product rails (featured, most-requested, offers, split into
 * piece/weighed rows with the in-card stepper) → a card that leads to the full
 * categories page. The old "كل المنتجات" grid is gone: it only repeated the rails
 * and made the page endless; the full list stays reachable at `/products`.
 * Everything comes from the real catalog API; a rail whose list is empty is
 * hidden entirely. Card steppers add to the real server cart (keyed by the
 * customer's token or a remembered guest phone), so quantities and chosen pack
 * weights are the server's truth.
 */
@Component({
  selector: 'mp-home-page',
  imports: [
    RouterLink,
    LucideAngularModule,
    HeroCarousel,
    ProductRail,
    GuestPhonePrompt,
  ],
  providers: [provideIcons({ Store, LayoutGrid, ChevronLeft })],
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

  /** The discovery area the hero's CTA scrolls into view. */
  private readonly discovery = viewChild<ElementRef<HTMLElement>>('discovery');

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
      features: ['توصيل سريع ٣٠–٤٥ دقيقة', 'توصيل مجاني فوق ٥٠٠ ج.م'],
      ctaLabel: 'ابدأ الطلب دلوقتي',
      ariaLabel: 'الشريحة الأولى: تنوع المنتجات',
    },
    {
      id: 'scheduled',
      title: 'توصيل ٢٤ ساعة في المعاد اللي تختاره',
      text: 'بنغطي كل مناطق التوصيل: فوري يوصل في ٣٠–٤٥ دقيقة، أو أوردر مجدول في الوقت اللي يناسبك بالظبط.',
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

  /** Categories for the discovery strip (empty until the API resolves). */
  protected readonly categories = this.catalog.categories;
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

  /** Rail data — an empty list hides the corresponding rail. */
  protected readonly featured = signal<readonly ProductDto[]>([]);
  protected readonly mostRequested = signal<readonly ProductDto[]>([]);
  protected readonly offers = signal<readonly ProductDto[]>([]);

  constructor() {
    this.catalog
      .loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
    this.loadRails();
    if (this.auth.role() === 'Customer' || this.cart.guestPhone() !== null) {
      this.cart
        .load()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  protected onCta(): void {
    this.discovery()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected openCategory(id: number): void {
    void this.router.navigate(['/products'], { queryParams: { category: id } });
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

  /**
   * Loads the three rails independently: a failed or empty rail simply renders
   * nothing (no empty section, no error banner).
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
