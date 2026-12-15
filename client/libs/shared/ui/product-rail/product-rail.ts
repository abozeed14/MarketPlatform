import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Renderer2,
  afterNextRender,
  afterRenderEffect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { LucideAngularModule, ChevronRight } from 'lucide-angular';
import { ProductDto } from '@shared/data-access';
import { ProductCard, ProductLineSnapshot } from '../product-card/product-card';
import { WeightPricePick } from '../weight-price-picker/weighed-selection';
import { provideIcons } from '../lucide-icons';

/**
 * Horizontal product rail with scroll snap and previous/next arrows.
 *
 * Purely presentational: products, cart lines, weighed picks and the optional
 * delivery label come from the parent. Arrow state is derived from the scroll
 * position, so the last-few-items case never offers an arrow that does nothing.
 */
@Component({
  selector: 'mp-product-rail',
  templateUrl: './product-rail.html',
  styleUrl: './product-rail.scss',
  imports: [ProductCard, LucideAngularModule],
  providers: [provideIcons({ ChevronRight })],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductRail {
  readonly title = input<string | null>(null);
  readonly products = input<readonly ProductDto[]>([]);
  readonly lines = input<Record<number, readonly ProductLineSnapshot[] | undefined>>({});
  readonly picks = input<Record<number, WeightPricePick | undefined>>({});
  readonly deliveryLabel = input<string | null>(null);

  readonly quantityChange = output<{
    productId: number;
    quantity: number;
    weightKg: number | null;
  }>();
  readonly pickChange = output<{ productId: number; pick: WeightPricePick }>();
  readonly open = output<ProductDto>();

  protected readonly atStart = signal(true);
  protected readonly atEnd = signal(true);
  protected readonly hasOverflow = signal(false);
  /** Scroll progress bar: thumb width (% of track) and its inline-start offset. */
  protected readonly thumbPercent = signal(100);
  protected readonly thumbOffsetPercent = signal(0);

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly renderer = inject(Renderer2);
  private readonly destroyRef = inject(DestroyRef);
  private cleanupScroll: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor() {
    afterNextRender(() => {
      const element = this.scroller()?.nativeElement;
      if (!element) return;

      this.cleanupScroll = this.renderer.listen(element, 'scroll', () => this.updateArrows());
      if (typeof ResizeObserver !== 'undefined') {
        this.resizeObserver = new ResizeObserver(() => this.updateArrows());
        this.resizeObserver.observe(element);
      }
      this.updateArrows();
    });

    afterRenderEffect(() => {
      // Re-evaluate whenever the rendered cards change.
      this.products();
      this.updateArrows();
    });

    this.destroyRef.onDestroy(() => {
      this.cleanupScroll?.();
      this.resizeObserver?.disconnect();
    });
  }

  protected linesFor(productId: number): readonly ProductLineSnapshot[] {
    return this.lines()[productId] ?? [];
  }

  protected pickFor(productId: number): WeightPricePick | null {
    return this.picks()[productId] ?? null;
  }

  protected previous(): void {
    this.scrollBy(-1);
  }

  protected next(): void {
    this.scrollBy(1);
  }

  private scrollBy(direction: -1 | 1): void {
    const element = this.scroller()?.nativeElement;
    if (!element) return;

    const isRtl = getComputedStyle(element).direction === 'rtl';
    const amount = Math.max(element.clientWidth * 0.8, 160);
    const delta = (isRtl ? -1 : 1) * direction * amount;
    const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    element.scrollBy({ left: delta, behavior: reducedMotion ? 'auto' : 'smooth' });
  }

  private updateArrows(): void {
    const element = this.scroller()?.nativeElement;
    if (!element) return;

    const maxScroll = element.scrollWidth - element.clientWidth;
    const overflow = maxScroll > 1;
    const position = Math.abs(element.scrollLeft);

    this.hasOverflow.set(overflow);
    this.atStart.set(!overflow || position <= 1);
    this.atEnd.set(!overflow || position >= maxScroll - 1);

    const thumb = element.scrollWidth > 0
      ? Math.min(100, (element.clientWidth / element.scrollWidth) * 100)
      : 100;
    const progress = maxScroll > 0 ? Math.min(1, position / maxScroll) : 0;
    this.thumbPercent.set(thumb);
    this.thumbOffsetPercent.set(progress * (100 - thumb));
  }
}
