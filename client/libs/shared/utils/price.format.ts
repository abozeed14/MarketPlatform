/**
 * EGP price formatting.
 *
 * Values from the API are plain numbers in Egyptian pounds. Display follows the
 * approved prototype: Arabic-Indic digits (`ar-EG`) with at most two decimals,
 * followed by the `ج.م` currency mark. This module never does business maths on
 * prices (no totals, no delivery fees) — it only renders a number it is given.
 */

import type { ProductUnit } from '@shared/data-access';

const EGP_MARK = 'ج.م';

/** Locale used for money in the customer-facing UI (Arabic-Indic digits). */
const MONEY_LOCALE = 'ar-EG';

const moneyFormatter = new Intl.NumberFormat(MONEY_LOCALE, {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Rounds to 2 decimals the same way the prototype does before formatting. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Formats a number as a bare localized amount (no currency mark). */
export function formatAmount(value: number): string {
  if (!Number.isFinite(value)) return '';
  return moneyFormatter.format(round2(value));
}

/** Formats an amount with the EGP mark, e.g. `٥٠٠ ج.م`. */
export function formatEgp(value: number): string {
  const amount = formatAmount(value);
  return amount ? `${amount} ${EGP_MARK}` : '';
}

/**
 * Weighed products are sold in preset packs only (0.25 / 0.5 / 1 / 2 kg).
 * These are the prototype's approved Arabic labels; any other weight falls back
 * to a plain localized kg label so an unexpected option is still readable.
 */
const PACK_LABELS = new Map<number, string>([
  [0.25, 'ربع كيلو'],
  [0.5, 'نص كيلو'],
  [1, '١ كيلو'],
  [2, '٢ كيلو'],
]);

/** Label for a preset weight pack, e.g. `نص كيلو`. */
export function formatPackLabel(weightKg: number): string {
  return PACK_LABELS.get(weightKg) ?? `${formatAmount(weightKg)} كجم`;
}

/** True when a weight matches one of the approved preset packs. */
export function isPresetPack(weightKg: number): boolean {
  return PACK_LABELS.has(weightKg);
}

/**
 * The same packs, shortened for the in-card weight tiles: the card column is too
 * narrow for "ربع كيلو" / "نص كيلو" to stay on one line, so the tiles use a
 * quantity + unit that always fits. The cart and the detail screen keep the full
 * names above.
 */
const COMPACT_PACK_LABELS = new Map<number, string>([
  [0.25, '¼ كيلو'],
  [0.5, '½ كيلو'],
  [1, '١ كيلو'],
  [2, '٢ كيلو'],
]);

/** Compact tile label for a preset pack, e.g. `½ كيلو`. */
export function formatCompactPackLabel(weightKg: number): string {
  return COMPACT_PACK_LABELS.get(weightKg) ?? formatPackLabel(weightKg);
}

/**
 * A weight rendered as a readable value with the `كيلو` unit, e.g. `½ كيلو`,
 * `١ كيلو` or `١٫٥ كيلو`. Used by the card's add control to show the total
 * weight a weighed line adds (the compact pack symbols for the preset packs,
 * a localized amount otherwise).
 */
export function formatWeightKgLabel(weightKg: number): string {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return '';
  return COMPACT_PACK_LABELS.get(weightKg) ?? `${formatAmount(weightKg)} كيلو`;
}

/**
 * Label for a weighed cart line: the preset name for a pack, or an approximate
 * weight for a custom amount (`≈ ٠٫٢٨ كجم`).
 */
export function formatWeighedLineLabel(weightKg: number): string {
  return PACK_LABELS.get(weightKg) ?? `≈ ${formatApproxWeightKg(weightKg)}`;
}

/**
 * The approximate weight a custom EGP amount buys, rounded to the nearest 10 g
 * (0.01 kg) and rendered with the `كجم` unit, e.g. `٠٫٢٨ كجم`. Used by the
 * custom-amount control to preview the weight it will add to the cart.
 */
export function formatApproxWeightKg(weightKg: number): string {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return '';
  const rounded = Math.round(weightKg * 100) / 100;
  return `${formatAmount(rounded)} كجم`;
}

/**
 * Arabic display labels for a product's selling unit, keyed by the numeric
 * `ProductUnit` wire values. `ProductUnit` is imported as a *type only* to keep
 * this module free of a runtime import cycle with the `data-access` barrel
 * (Piece=0, Kg=1, Liter=2, Pack=3).
 */
const UNIT_LABELS: Record<ProductUnit, string> = {
  0: 'قطعة',
  1: 'كجم',
  2: 'لتر',
  3: 'عبوة',
};

/** Arabic display label for a product unit, e.g. `Kg` → `كجم`. */
export function formatUnitLabel(unit?: ProductUnit | null): string {
  return unit == null ? '' : (UNIT_LABELS[unit] ?? '');
}

/**
 * Formats a per-unit price, appending the product's unit in Arabic (e.g.
 * `٢٥ ج.م / كجم`). The unit always comes from the API — never hardcoded here.
 */
export function formatPricePerUnit(value: number, unit?: ProductUnit | null): string {
  const amount = formatAmount(value);
  if (!amount) return '';
  const label = formatUnitLabel(unit);
  return label ? `${amount} ${EGP_MARK} / ${label}` : `${amount} ${EGP_MARK}`;
}
