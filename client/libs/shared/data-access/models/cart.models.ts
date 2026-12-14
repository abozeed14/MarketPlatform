import { PricingType } from './enums';

export interface CartItemDto {
  id: number;
  productId: number;
  productName: string;
  /** The product's current image, or `null` when it has none. */
  productImageUrl: string | null;
  pricingType: PricingType;
  pricePerUnit: number;
  quantity: number;
  weightKg: number | null;
  itemNote: string | null;
  estimatedLineTotal: number;
}

export interface CartDto {
  items: CartItemDto[];
  estimatedTotal: number;
  containsWeighedItems: boolean;
  /** Arabic estimate notice; present when the cart contains weighed items. */
  estimateNotice: string | null;
}

export interface CartItemRequest {
  productId: number;
  quantity: number;
  weightKg?: number | null;
  itemNote?: string | null;
}

/**
 * Omitting `weightKg` keeps the existing weight; omitting/blanking `itemNote`
 * clears the note.
 */
export interface UpdateCartItemRequest {
  quantity: number;
  weightKg?: number | null;
  itemNote?: string | null;
}
