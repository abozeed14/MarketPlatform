import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ProductDto } from '@shared/data-access';
import { ProductCard } from '../product-card/product-card';

export interface ProductQuantityChange {
  productId: number;
  quantity: number;
}

export interface ProductWeightChange {
  productId: number;
  weightKg: number;
}

/**
 * The browse grid ("كل المنتجات") — the same `ProductCard` repeated in a
 * responsive grid (3 columns on mobile, 5 from 1000px, matching the approved
 * UI). Purely presentational: it renders the products it is given and forwards
 * the per-card user intent; quantity / weight state is owned by the parent.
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
  readonly quantities = input<Record<number, number | undefined>>({});
  readonly selectedWeights = input<Record<number, number | null | undefined>>({});
  readonly deliveryLabel = input<string | null>(null);

  readonly quantityChange = output<ProductQuantityChange>();
  readonly weightChange = output<ProductWeightChange>();
  readonly open = output<ProductDto>();
  /** A card asked for the custom-amount control; forwarded to the parent. */
  readonly customAmount = output<ProductDto>();

  protected emitQuantity(productId: number, quantity: number): void {
    this.quantityChange.emit({ productId, quantity });
  }

  protected emitWeight(productId: number, weightKg: number): void {
    this.weightChange.emit({ productId, weightKg });
  }
}
