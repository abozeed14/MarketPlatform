import { PricingType, SelectionMode } from './enums';

export interface CartItemDto {
  id: number;
  productId: number;
  productName: string;
  /** The product's current image, or `null` when it has none. */
  productImageUrl: string | null;
  pricingType: PricingType;
  pricePerUnit: number;
  quantity: number;
  /** The per-unit weight of this line (the chosen kg, or the kg an amount buys). */
  weightKg: number | null;
  itemNote: string | null;
  estimatedLineTotal: number;
  /** How the customer picked the line: piece, kg weight, or EGP amount. */
  selectionMode: SelectionMode;
  /** The unit value: `1` for a piece, the chosen kg, or the chosen EGP amount. */
  selectionUnitValue: number;
  /** The whole line's weight (`weightKg × quantity`); `null` for a piece line. */
  totalWeightKg: number | null;
  /** The product's max weight for a weighed line, so the stepper can cap `+`. */
  maxWeightKg: number | null;
}

export interface CartDto {
  items: CartItemDto[];
  estimatedTotal: number;
  containsWeighedItems: boolean;
  /** Arabic estimate notice; present when the cart contains weighed items. */
  estimateNotice: string | null;
}

/** How the customer picked a unit, carried on every cart write. */
export interface CartSelection {
  mode: SelectionMode;
  unitValue: number;
}

export interface CartItemRequest {
  productId: number;
  quantity: number;
  weightKg?: number | null;
  itemNote?: string | null;
  selectionMode?: SelectionMode | null;
  selectionUnitValue?: number | null;
}

/**
 * Omitting `weightKg` keeps the existing weight; omitting/blanking `itemNote`
 * clears the note. `selectionMode`/`selectionUnitValue` re-state the line's
 * selection so the server recomputes weight and estimate from it.
 */
export interface UpdateCartItemRequest {
  quantity: number;
  weightKg?: number | null;
  itemNote?: string | null;
  selectionMode?: SelectionMode | null;
  selectionUnitValue?: number | null;
}
