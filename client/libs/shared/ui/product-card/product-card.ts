import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { LucideAngularModule, Clock, ShoppingBag } from 'lucide-angular';
import { PricingType, ProductDto, SelectionMode } from '@shared/data-access';
import { formatAmount, formatEgp, formatUnitLabel, formatWeightKgLabel } from '@shared/utils';
import { CardAddControl } from '../card-add-control/card-add-control';
import { provideIcons } from '../lucide-icons';
import { WeightPricePicker } from '../weight-price-picker/weight-price-picker';
import {
  WeightPricePick,
  defaultPick,
  isPickValid,
  parseAmount,
  pickSelection,
  pickWeightKg,
} from '../weight-price-picker/weighed-selection';

export type ProductCardSize = 'grid' | 'rail';

/** One cart line for a product, as the card needs it to show a quantity. */
export interface ProductLineSnapshot {
  weightKg: number | null;
  quantity: number;
  /** How the line was picked, so the card matches the exact selection. */
  selectionMode: SelectionMode;
  selectionUnitValue: number;
}

/** What the card's stepper asks the parent to do for the current choice. */
export interface ProductCardQuantityChange {
  quantity: number;
  /** The chosen per-unit weight; `null` for a fixed product. Display only. */
  weightKg: number | null;
  /** How the customer picked the unit: piece, kg weight, or EGP amount. */
  selectionMode: SelectionMode;
  /** The unit value: `1` for a piece, the chosen kg, or the chosen EGP amount. */
  selectionUnitValue: number;
}

/**
 * Presentational product card — one base design for every product type.
 *
 * Everything it shows comes from the API `ProductDto` or from inputs supplied
 * by the parent; it never calls HTTP and never computes a cart total. The add
 * control floats over the image (bottom corner) and shows the cart line for the
 * current selection; a weighed product carries the full weight/price control
 * *inside* the card (no bottom sheet). The parent owns the persisted pick and
 * the cart lines.
 */
@Component({
  selector: 'mp-product-card',
  templateUrl: './product-card.html',
  styleUrl: './product-card.scss',
  imports: [CardAddControl, WeightPricePicker, LucideAngularModule],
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
  /** Bumped on every pick change so the add control collapses for the new choice. */
  protected readonly pickRevision = signal(0);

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

  /** The selection the current choice writes to the cart; `null` when unusable. */
  protected readonly currentSelection = computed<{
    mode: SelectionMode;
    unitValue: number;
  } | null>(() => {
    const product = this.product();
    if (!this.isWeighed()) return { mode: SelectionMode.Piece, unitValue: 1 };
    const pick = this.effectivePick();
    return pick ? pickSelection(product, pick) : null;
  });

  /** The quantity of the line matching the current selection. */
  protected readonly currentQuantity = computed(() => {
    const lines = this.lines();
    const selection = this.currentSelection();
    if (selection === null) return 0;
    return lines
      .filter(
        (line) =>
          line.selectionMode === selection.mode &&
          Math.abs(line.selectionUnitValue - selection.unitValue) < 0.0001,
      )
      .reduce((total, line) => total + line.quantity, 0);
  });

  protected readonly canAdjust = computed(
    () => this.selectedValid() && (!this.isWeighed() || this.selectedWeightKg() !== null),
  );

  /**
   * The label the add control shows: the piece count for a fixed product, the
   * total weight for a weighed pack, or the total amount for a weighed custom
   * amount. `''` while the current selection holds nothing in the cart.
   */
  protected readonly controlValueLabel = computed(() => {
    const quantity = this.currentQuantity();
    if (quantity <= 0) return '';
    const product = this.product();
    if (!this.isWeighed()) return formatAmount(quantity);
    const pick = this.effectivePick();
    if (!pick) return '';
    if (pick.mode === 'weight') {
      const unit = pickWeightKg(product, pick);
      return unit === null ? '' : formatWeightKgLabel(unit * quantity);
    }
    const amount = parseAmount(pick.amountText);
    return amount === null ? '' : `${formatAmount(amount * quantity)} جنيه`;
  });

  /**
   * The highest quantity the next `+` may reach. For a weighed product this is
   * however many units of the current selection still fit inside the product's
   * maximum weight, so `+` can never push a line past the API's bound.
   */
  protected readonly controlMax = computed(() => {
    if (!this.isWeighed()) return 99;
    const unit = this.selectedWeightKg();
    if (unit === null || unit <= 0) return 1;
    const product = this.product();
    const maxWeight = product.maxWeightKg && product.maxWeightKg > 0 ? product.maxWeightKg : 10;
    return Math.max(1, Math.floor(maxWeight / unit));
  });

  protected onPickChange(next: WeightPricePick): void {
    this.localPick.set(next);
    this.pickRevision.update((value) => value + 1);
    this.pickChange.emit(next);
  }

  protected emitQuantity(quantity: number): void {
    const selection = this.currentSelection();
    if (selection === null) return;
    this.quantityChange.emit({
      quantity,
      weightKg: this.selectedWeightKg(),
      selectionMode: selection.mode,
      selectionUnitValue: selection.unitValue,
    });
  }

  protected onOpen(): void {
    this.open.emit(this.product());
  }
}
