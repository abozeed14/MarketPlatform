/**
 * EGP price formatting.
 *
 * Values from the API are plain numbers in Egyptian pounds. Display follows the
 * approved prototype: Arabic-Indic digits (`ar-EG`) with at most two decimals,
 * followed by the `ج.م` currency mark. This module never does business maths on
 * prices (no totals, no delivery fees) — it only renders a number it is given.
 */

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

/**
 * Formats a per-unit price, appending the API-provided unit (e.g. `كيلو`).
 * The unit string always comes from the API — never hardcoded here.
 */
export function formatPricePerUnit(value: number, unit?: string | null): string {
  const amount = formatAmount(value);
  if (!amount) return '';
  return unit ? `${amount} ${EGP_MARK} / ${unit}` : `${amount} ${EGP_MARK}`;
}
