import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PricingType, ProductDto, SelectionMode } from '@shared/data-access';
import { ProductLineSnapshot } from '../product-card/product-card';
import { WeightPricePick } from '../weight-price-picker/weighed-selection';
import { RailTrack } from './rail-track';

/**
 * A home section: one title and up to two horizontal tracks — fixed/piece
 * products in one row, weighed products in the other.
 *
 * The two pricing types are never mixed in a row: a weighed card is taller than
 * a fixed one (it carries the in-card weight/price control), so mixing them
 * leaves the fixed cards mostly empty space. There are no sub-headings — the
 * shopper simply sees two rows of the same section. A section with only one
 * pricing type renders one row; an empty section renders nothing.
 *
 * Purely presentational: products, cart lines and weighed picks come from the
 * parent, which owns the persisted choices and the server cart.
 */
@Component({
  selector: 'mp-product-rail',
  templateUrl: './product-rail.html',
  styleUrl: './product-rail.scss',
  imports: [RailTrack],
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
    selectionMode: SelectionMode;
    selectionUnitValue: number;
  }>();
  readonly pickChange = output<{ productId: number; pick: WeightPricePick }>();
  readonly open = output<ProductDto>();

  /** Nothing at all is rendered for an empty section. */
  protected readonly hasProducts = computed(() => this.products().length > 0);

  /** Fixed/piece products — the first row. */
  protected readonly fixedProducts = computed(() =>
    this.products().filter((product) => product.pricingType !== PricingType.Weighed),
  );

  /** Weighed products — their own row. */
  protected readonly weighedProducts = computed(() =>
    this.products().filter((product) => product.pricingType === PricingType.Weighed),
  );
}
