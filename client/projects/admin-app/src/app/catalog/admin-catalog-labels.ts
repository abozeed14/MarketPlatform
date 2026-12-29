import { PricingType, ProductUnit } from '@shared/data-access';

/**
 * Admin-only Arabic vocabulary for the catalog screens.
 *
 * Kept inside the admin app (like `admin-order-status.ts`) so the admin and
 * customer vocabularies never mix: the customer app names a pricing type by how
 * it is bought, while staff read it as بالوزن / بالقطعة.
 */
export const PRICING_TYPE_LABEL: Record<PricingType, string> = {
  [PricingType.Fixed]: 'بالقطعة',
  [PricingType.Weighed]: 'بالوزن',
};

/** The preset weighed packs the API accepts (contract §2.8) — 0.25 / 0.5 / 1 / 2 kg. */
export const PRESET_PACKS: readonly number[] = [0.25, 0.5, 1, 2];

/** The four selling units staff pick from (§2.5); labels come from `formatUnitLabel`. */
export const PRODUCT_UNITS: readonly ProductUnit[] = [
  ProductUnit.Piece,
  ProductUnit.Kg,
  ProductUnit.Liter,
  ProductUnit.Pack,
];

/** The server's effective custom-weight bounds when a product leaves them null (§2.6). */
export const DEFAULT_MIN_WEIGHT_KG = 0.1;
export const DEFAULT_MAX_WEIGHT_KG = 10;

/**
 * The internal rail sizes the customer app requests (featured / most-requested).
 * Guidance for staff only — never enforced here and never shown to customers.
 */
export const FEATURED_RAIL_LIMIT = 30;
export const MOST_REQUESTED_RAIL_LIMIT = 20;
