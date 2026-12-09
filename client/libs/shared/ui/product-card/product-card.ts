import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PricingType, ProductDto, ProductWeightOptionDto } from '@shared/data-access';
import { formatAmount, formatEgp, formatPricePerUnit } from '@shared/utils';
import { QuantityStepper } from '../quantity-stepper/quantity-stepper';

export type ProductCardSize = 'grid' | 'rail';

const weightFormatter = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 });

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
  imports: [QuantityStepper],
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

  /** Only preset weights the API marks active are offered. */
  protected readonly activeWeights = computed<ProductWeightOptionDto[]>(() =>
    (this.product().weightOptions ?? []).filter((option) => option.isActive),
  );

  protected readonly priceText = computed(() => {
    const product = this.product();
    return this.isWeighed()
      ? formatPricePerUnit(product.pricePerUnit, product.unit)
      : formatEgp(product.pricePerUnit);
  });

  protected readonly canAdjust = computed(() => !this.isWeighed() || this.selectedWeightKg() !== null);

  protected weightLabel(weightKg: number): string {
    return `${weightFormatter.format(weightKg)} كجم`;
  }

  protected estimatedPrice(option: ProductWeightOptionDto): string {
    return formatEgp(option.estimatedPrice);
  }

  protected selectWeight(weightKg: number, event: Event): void {
    event.stopPropagation();
    this.weightChange.emit(weightKg);
  }

  protected emitQuantity(value: number): void {
    this.quantityChange.emit(value);
  }

  protected onOpen(): void {
    this.open.emit(this.product());
  }
}
