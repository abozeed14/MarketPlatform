import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { LucideAngularModule, Clock, ShoppingBag } from 'lucide-angular';
import { PricingType, ProductDto, ProductWeightOptionDto } from '@shared/data-access';
import { formatEgp, formatPackLabel, formatPricePerUnit } from '@shared/utils';
import { QuantityStepper } from '../quantity-stepper/quantity-stepper';
import { provideIcons } from '../lucide-icons';

export type ProductCardSize = 'grid' | 'rail';

/**
 * Presentational product card.
 *
 * Everything it shows comes from the API `ProductDto` or from inputs supplied
 * by the parent — it never calls HTTP, never invents an ETA or a delivery
 * promise, and never computes prices or cart totals. It emits the user's
 * intent (`quantityChange`, `weightChange`, `open`) and nothing else.
 *
 * For weighed products the parent supplies `selectedWeightKg`; the card only
 * reflects it and offers the active preset weights returned by the API.
 */
@Component({
  selector: 'mp-product-card',
  templateUrl: './product-card.html',
  styleUrl: './product-card.scss',
  imports: [QuantityStepper, LucideAngularModule],
  providers: [provideIcons({ Clock, ShoppingBag })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.size-rail]': "size() === 'rail'",
  },
})
export class ProductCard {
  readonly product = input.required<ProductDto>();
  readonly quantity = input(0);
  /** Optional, parent-supplied delivery-time label. Never fabricated here. */
  readonly deliveryLabel = input<string | null>(null);
  readonly size = input<ProductCardSize>('grid');
  readonly selectedWeightKg = input<number | null>(null);

  readonly quantityChange = output<number>();
  readonly weightChange = output<number>();
  readonly open = output<ProductDto>();

  protected readonly isWeighed = computed(() => this.product().pricingType === PricingType.Weighed);

  /** True when the API returns a server-computed discounted price. */
  protected readonly hasOffer = computed(() => this.product().discountedPrice != null);

  /** Only preset weights the API marks active are offered. */
  protected readonly activeWeights = computed<ProductWeightOptionDto[]>(() =>
    (this.product().weightOptions ?? []).filter((option) => option.isActive),
  );

  /** The price to lead with — the API's discounted price when there is one. */
  protected readonly priceText = computed(() => {
    const product = this.product();
    const value = product.discountedPrice ?? product.pricePerUnit;
    return this.isWeighed()
      ? formatPricePerUnit(value, product.unit)
      : formatEgp(value);
  });

  /** The undiscounted price, shown struck through when an offer applies. */
  protected readonly originalPriceText = computed(() => {
    const product = this.product();
    return this.isWeighed()
      ? formatPricePerUnit(product.pricePerUnit, product.unit)
      : formatEgp(product.pricePerUnit);
  });

  /**
   * The weight a weighed product is bought at right now. The parent's choice
   * wins; otherwise 1 kg (when the API offers it) so the card is usable — and
   * addable in a single tap — the moment it renders.
   */
  protected readonly effectiveWeightKg = computed<number | null>(() => {
    const chosen = this.selectedWeightKg();
    if (chosen !== null) {
      return chosen;
    }
    const weights = this.activeWeights();
    if (!weights.length) {
      return null;
    }
    return (weights.find((option) => option.weightKg === 1) ?? weights[0]).weightKg;
  });

  /** The API estimate for the selected weight, shown once next to the price. */
  protected readonly estimatedText = computed(() => {
    const weight = this.effectiveWeightKg();
    if (weight === null) {
      return '';
    }
    const option = this.activeWeights().find((candidate) => candidate.weightKg === weight);
    return option ? formatEgp(option.estimatedPrice) : '';
  });

  protected readonly canAdjust = computed(() => !this.isWeighed() || this.effectiveWeightKg() !== null);

  protected weightLabel(weightKg: number): string {
    return formatPackLabel(weightKg);
  }

  protected selectWeight(weightKg: number, event: Event): void {
    event.stopPropagation();
    this.weightChange.emit(weightKg);
  }

  protected emitQuantity(value: number): void {
    // A weighed product is addable straight away: publish the preset weight so
    // the parent attaches the same weight it shows as selected.
    const weight = this.effectiveWeightKg();
    if (this.isWeighed() && weight !== null && this.selectedWeightKg() === null) {
      this.weightChange.emit(weight);
    }
    this.quantityChange.emit(value);
  }

  protected onOpen(): void {
    this.open.emit(this.product());
  }
}
