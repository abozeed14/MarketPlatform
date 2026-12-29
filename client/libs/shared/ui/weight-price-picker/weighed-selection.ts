import { PricingType, ProductDto, ProductWeightOptionDto, SelectionMode } from '@shared/data-access';
import { formatAmount, formatApproxWeightKg, formatPackLabel } from '@shared/utils';

/**
 * The two ways a weighed product is chosen inside its card: a preset pack
 * ("اختيار الوزن") or a custom amount in EGP ("تحديد السعر").
 */
export type WeightMode = 'weight' | 'price';

/**
 * The shopper's whole choice for one weighed product. Kept as a plain value so
 * it can be persisted (a card unmounts when the shopper navigates away) and
 * re-applied unchanged when the card comes back.
 */
export interface WeightPricePick {
  mode: WeightMode;
  /** The preset pack selected in weight mode. */
  presetWeightKg: number | null;
  /** The raw EGP amount typed in price mode (Latin digits, one optional dot). */
  amountText: string;
}

/** Server defaults for a customer-requested custom weight (see `CatalogRules`). */
export const DEFAULT_MIN_WEIGHT_KG = 0.1;
export const DEFAULT_MAX_WEIGHT_KG = 10;

/** The pack preselected when a weighed card first renders. */
const DEFAULT_PRESET_KG = 1;

/** Only preset weights the API marks active are offered. */
export function activeWeightOptions(product: ProductDto): ProductWeightOptionDto[] {
  return (product.weightOptions ?? []).filter((option) => option.isActive);
}

/**
 * The discounted per-kg (per-unit) price, matching what the API charges a
 * weighed line — the API's `discountedPrice` when there is an offer, otherwise
 * `pricePerUnit`. Never the undiscounted price when a discount exists.
 */
export function perKgPrice(product: ProductDto): number | null {
  const value = product.discountedPrice ?? product.pricePerUnit;
  return value > 0 ? value : null;
}

/** The effective minimum custom weight in kg (the API value, else the default). */
export function minWeightKg(product: ProductDto): number {
  const value = product.minWeightKg;
  return value !== null && value !== undefined && value > 0 ? value : DEFAULT_MIN_WEIGHT_KG;
}

/** The effective maximum custom weight in kg (the API value, else the default). */
export function maxWeightKg(product: ProductDto): number {
  const value = product.maxWeightKg;
  return value !== null && value !== undefined && value > 0 ? value : DEFAULT_MAX_WEIGHT_KG;
}

/** The pack a weighed card opens on: 1 kg when offered, else the first. */
export function defaultPresetKg(product: ProductDto): number | null {
  const options = activeWeightOptions(product);
  if (!options.length) return null;
  return (options.find((option) => option.weightKg === DEFAULT_PRESET_KG) ?? options[0]).weightKg;
}

/** A clean starting pick: the default pack in weight mode, no amount typed. */
export function defaultPick(product: ProductDto): WeightPricePick {
  const preset = defaultPresetKg(product);
  return {
    mode: preset === null ? 'price' : 'weight',
    presetWeightKg: preset,
    amountText: '',
  };
}

/** Keeps digits (Arabic-Indic or Latin) plus a single decimal dot. */
export function normalizeAmountText(raw: string): string {
  const latin = raw.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code - (code >= 0x06f0 ? 0x06f0 : 0x0660));
  });
  const cleaned = latin.replace(/[^\d.]/g, '');
  const dot = cleaned.indexOf('.');
  if (dot === -1) return cleaned;
  return `${cleaned.slice(0, dot + 1)}${cleaned.slice(dot + 1).replace(/\./g, '')}`;
}

/** A Latin-digit amount for an input's value, e.g. `62.5`. */
export function plainAmountText(value: number): string {
  return String(Math.round(value * 100) / 100);
}

/** The parsed EGP amount, or null while the field is empty/unusable. */
export function parseAmount(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed === '.') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

/** The weight a typed EGP amount buys (nearest 10 g), or null when unusable. */
export function amountToWeightKg(product: ProductDto, amountText: string): number | null {
  const amount = parseAmount(amountText);
  const perKg = perKgPrice(product);
  if (amount === null || amount <= 0 || perKg === null) return null;
  return Math.round((amount / perKg) * 100) / 100;
}

/** The weight the pick would put in the cart: a preset pack or a custom amount. */
export function pickWeightKg(product: ProductDto, pick: WeightPricePick): number | null {
  return pick.mode === 'weight'
    ? pick.presetWeightKg
    : amountToWeightKg(product, pick.amountText);
}

/**
 * How a pick maps onto the cart's selection columns: a fixed product is a
 * piece, a preset is a kg weight, and a custom amount is an EGP amount. `null`
 * while the pick cannot be resolved (no pack, or an unusable amount).
 */
export function pickSelection(
  product: ProductDto,
  pick: WeightPricePick,
): { mode: SelectionMode; unitValue: number } | null {
  if (product.pricingType !== PricingType.Weighed) {
    return { mode: SelectionMode.Piece, unitValue: 1 };
  }
  if (pick.mode === 'weight') {
    return pick.presetWeightKg === null
      ? null
      : { mode: SelectionMode.Weight, unitValue: pick.presetWeightKg };
  }
  const amount = parseAmount(pick.amountText);
  return amount === null || amount <= 0
    ? null
    : { mode: SelectionMode.Amount, unitValue: amount };
}

/** A clear Arabic reason the pick cannot be added, or null when it is valid. */
export function pickError(product: ProductDto, pick: WeightPricePick): string | null {
  if (pick.mode !== 'price') return null;
  const text = pick.amountText.trim();
  if (!text) return null;
  const amount = parseAmount(text);
  if (amount === null) return 'اكتب مبلغ صحيح بالجنيه.';
  if (amount <= 0) return 'المبلغ لازم يكون أكبر من صفر.';
  if (perKgPrice(product) === null) return 'سعر المنتج ده مش متاح دلوقتي.';
  const weight = amountToWeightKg(product, text);
  if (weight === null) return 'اكتب مبلغ صحيح بالجنيه.';
  if (weight < minWeightKg(product)) {
    return `المبلغ صغير أوي — أقل وزن ${formatApproxWeightKg(minWeightKg(product))}.`;
  }
  if (weight > maxWeightKg(product)) {
    return `المبلغ كبير — أقصى وزن ${formatApproxWeightKg(maxWeightKg(product))}.`;
  }
  return null;
}

/** True when the pick resolves to a weight and passes the bounds check. */
export function isPickValid(product: ProductDto, pick: WeightPricePick): boolean {
  return pickWeightKg(product, pick) !== null && pickError(product, pick) === null;
}

/**
 * The estimated line total for a pick: the API's own estimate for a preset
 * pack, otherwise the weight scaled by the discounted per-kg price.
 */
export function pickEstimatedTotal(product: ProductDto, pick: WeightPricePick): number | null {
  if (pickError(product, pick) !== null) return null;
  const weight = pickWeightKg(product, pick);
  if (weight === null) return null;
  if (pick.mode === 'weight') {
    const option = activeWeightOptions(product).find((candidate) => candidate.weightKg === weight);
    if (option) return option.estimatedPrice;
  }
  const perKg = perKgPrice(product);
  return perKg === null ? null : Math.round(weight * perKg * 100) / 100;
}

/** The preset closest to an arbitrary weight, so a price converts to a tile. */
export function nearestPresetKg(product: ProductDto, weightKg: number): number | null {
  const options = activeWeightOptions(product);
  if (!options.length) return null;
  let best = options[0].weightKg;
  let gap = Math.abs(best - weightKg);
  for (const option of options) {
    const next = Math.abs(option.weightKg - weightKg);
    if (next < gap) {
      best = option.weightKg;
      gap = next;
    }
  }
  return best;
}

/** Switching modes carries the current choice over as its equivalent. */
export function switchPickMode(
  product: ProductDto,
  pick: WeightPricePick,
  next: WeightMode,
): WeightPricePick {
  if (next === pick.mode) return pick;
  if (next === 'weight' && !activeWeightOptions(product).length) return pick;
  if (next === 'price') {
    const weight = pick.presetWeightKg;
    const perKg = perKgPrice(product);
    return {
      ...pick,
      mode: 'price',
      amountText: weight !== null && perKg !== null ? plainAmountText(weight * perKg) : '',
    };
  }
  const weight = amountToWeightKg(product, pick.amountText);
  return {
    ...pick,
    mode: 'weight',
    presetWeightKg:
      weight === null ? defaultPresetKg(product) : nearestPresetKg(product, weight),
  };
}

/**
 * The result line for the current pick — the estimated price in weight mode
 * ("السعر: ١٨٠ جنيه") or the approximate weight in price mode
 * ("الوزن التقريبي: ١ كجم"). Null while the pick cannot be resolved.
 */
export function pickResult(
  product: ProductDto,
  pick: WeightPricePick,
): { label: string; value: string } | null {
  if (pick.mode === 'weight') {
    const total = pickEstimatedTotal(product, pick);
    return total === null ? null : { label: 'السعر', value: `${formatAmount(total)} جنيه` };
  }
  const weight = pickWeightKg(product, pick);
  return weight === null ? null : { label: 'الوزن التقريبي', value: formatApproxWeightKg(weight) };
}

/** The tile label for a preset pack, e.g. `نص كيلو`. */
export function presetLabel(weightKg: number): string {
  return formatPackLabel(weightKg);
}
