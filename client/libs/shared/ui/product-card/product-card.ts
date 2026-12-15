import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { LucideAngularModule, Clock, ShoppingBag } from 'lucide-angular';
import { PricingType, ProductDto } from '@shared/data-access';
import { formatEgp, formatUnitLabel } from '@shared/utils';
import { QuantityStepper } from '../quantity-stepper/quantity-stepper';
import { provideIcons } from '../lucide-icons';
import { WeightPricePicker } from '../weight-price-picker/weight-price-picker';
import {
  WeightPricePick,
  defaultPick,
  isPickValid,
  pickWeightKg,
} from '../weight-price-picker/weighed-selection';

export type ProductCardSize = 'grid' | 'rail';

/** One cart line for a product, as the card needs it to show a quantity. */
export interface ProductLineSnapshot {
  weightKg: number | null;
  quantity: number;
}

/** What the card's stepper asks the parent to do for the current choice. */
export interface ProductCardQuantityChange {
  quantity: number;
  /** The chosen weight for a weighed product; `null` for a fixed one. */
  weightKg: number | null;
}

/**
 * Presentational product card — one base design for every product type.
 *
 * Everything it shows comes from the API `ProductDto` or from inputs supplied
 * by the parent; it never calls HTTP and never computes a cart total. A weighed
 * product carries the full weight/price control *inside* the card (no bottom
 * sheet, no extra tap): the shopper picks a preset pack or a custom EGP amount
 * and the card attaches that weight to the stepper's add. The parent owns the
 * persisted pick and the cart lines.
 */
@Component({
  selector: 'mp-product-card',
  templateUrl: './product-card.html',
  styleUrl: './product-card.scss',
  imports: [QuantityStepper, WeightPricePicker, LucideAngularModule],
  providers: [provideIcons({ Clock, ShoppingBag })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.size-rail]': "size() === 'rail'",
  },
})
export class ProductCard {
  readonly product = input.required<ProductDto>();
  /** This product's cart lines — used to show the quantity of the current choice. */
  readonly lines = input<readonly ProductLineSnapshot[]>([]);
  /** The shopper's persisted weighed choice, restored after navigating back. */
  readonly pick = input<WeightPricePick | null>(null);
  /** Optional, parent-supplied delivery-time label. Never fabricated here. */
  readonly deliveryLabel = input<string | null>(null);
  readonly size = input<ProductCardSize>('grid');

  readonly pickChange = output<WeightPricePick>();
  readonly quantityChange = output<ProductCardQuantityChange>();
  readonly open = output<ProductDto>();

  /** The pick made on this card, before the parent echoes it back down. */
  private readonly localPick = signal<WeightPricePick | null>(null);

  protected readonly isWeighed = computed(
    () => this.product().pricingType === PricingType.Weighed,
  );

  /** True when the API returns a server-computed discounted price. */
  protected readonly hasOffer = computed(() => this.product().discountedPrice != null);

  /** The leading amount — the API's discounted price when there is one. */
  protected readonly priceValueText = computed(() =>
    formatEgp(this.product().discountedPrice ?? this.product().pricePerUnit),
  );

  /** The product's real unit from the API, labelled in Arabic. */
  protected readonly unitText = computed(() => formatUnitLabel(this.product().unit));

  /** The undiscounted price, shown struck through when an offer applies. */
  protected readonly originalPriceText = computed(() => formatEgp(this.product().pricePerUnit));

  /** The active pick: what the shopper just did, else what the parent restored. */
  protected readonly effectivePick = computed<WeightPricePick | null>(() => {
    const product = this.product();
    if (product.pricingType !== PricingType.Weighed) return null;
    return this.localPick() ?? this.pick() ?? defaultPick(product);
  });

  /** The weight the current choice would add to the cart. */
  protected readonly selectedWeightKg = computed<number | null>(() => {
    const pick = this.effectivePick();
    return pick ? pickWeightKg(this.product(), pick) : null;
  });

  /** False only for a weighed pick that is empty or out of bounds. */
  protected readonly selectedValid = computed<boolean>(() => {
    const pick = this.effectivePick();
    return pick === null ? true : isPickValid(this.product(), pick);
  });

  /** The quantity of the line matching the current choice (all lines when fixed). */
  protected readonly currentQuantity = computed(() => {
    const lines = this.lines();
    if (!this.isWeighed()) {
      return lines.reduce((total, line) => total + line.quantity, 0);
    }
    const weight = this.selectedWeightKg();
    if (weight === null) return 0;
    return lines
      .filter((line) => line.weightKg !== null && Math.abs(line.weightKg - weight) < 0.0001)
      .reduce((total, line) => total + line.quantity, 0);
  });

  protected readonly canAdjust = computed(
    () => this.selectedValid() && (!this.isWeighed() || this.selectedWeightKg() !== null),
  );

  protected onPickChange(next: WeightPricePick): void {
    this.localPick.set(next);
    this.pickChange.emit(next);
  }

  protected emitQuantity(quantity: number): void {
    this.quantityChange.emit({ quantity, weightKg: this.selectedWeightKg() });
  }

  protected onOpen(): void {
    this.open.emit(this.product());
  }
}
