import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ProductDto, SelectionMode } from '@shared/data-access';
import { ProductCard, ProductLineSnapshot } from '../product-card/product-card';
import { WeightPricePick } from '../weight-price-picker/weighed-selection';

export interface ProductQuantityChange {
  productId: number;
  quantity: number;
  /** The chosen per-unit weight for a weighed product; `null` for a fixed one. */
  weightKg: number | null;
  /** How the customer picked the unit: piece, kg weight, or EGP amount. */
  selectionMode: SelectionMode;
  /** The unit value: `1` for a piece, the chosen kg, or the chosen EGP amount. */
  selectionUnitValue: number;
}

export interface ProductPickChange {
  productId: number;
  pick: WeightPricePick;
}

/**
 * The browse grid ("كل المنتجات") — the same `ProductCard` repeated in a
 * responsive grid (2 columns on mobile, 4–5 from 1000px). Purely
 * presentational: it renders the products it is given and forwards the per-card
 * user intent; the cart lines and weighed picks are owned by the parent.
 */
@Component({
  selector: 'mp-product-grid',
  templateUrl: './product-grid.html',
  styleUrl: './product-grid.scss',
  imports: [ProductCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductGrid {
  readonly products = input.required<readonly ProductDto[]>();
  readonly lines = input<Record<number, readonly ProductLineSnapshot[] | undefined>>({});
  readonly picks = input<Record<number, WeightPricePick | undefined>>({});
  readonly deliveryLabel = input<string | null>(null);

  readonly quantityChange = output<ProductQuantityChange>();
  readonly pickChange = output<ProductPickChange>();
  readonly open = output<ProductDto>();

  protected emitQuantity(
    productId: number,
    change: {
      quantity: number;
      weightKg: number | null;
      selectionMode: SelectionMode;
      selectionUnitValue: number;
    },
  ): void {
    this.quantityChange.emit({
      productId,
      quantity: change.quantity,
      weightKg: change.weightKg,
      selectionMode: change.selectionMode,
      selectionUnitValue: change.selectionUnitValue,
    });
  }
}
