import {
  formatApproxWeightKg,
  formatEgp,
  formatPackLabel,
  formatPricePerUnit,
  formatUnitLabel,
  formatWeighedLineLabel,
  isPresetPack,
} from './price.format';

/**
 * The custom-amount feature converts an EGP amount into an approximate weight.
 * These helpers are the single place that renders that weight, so the digits,
 * rounding and label stay identical on the card, the sheet and the cart.
 */
describe('weighed-label formatting', () => {
  it('recognises the approved preset packs and nothing else', () => {
    expect(isPresetPack(0.25)).toBe(true);
    expect(isPresetPack(0.5)).toBe(true);
    expect(isPresetPack(1)).toBe(true);
    expect(isPresetPack(2)).toBe(true);
    expect(isPresetPack(0.28)).toBe(false);
    expect(isPresetPack(3)).toBe(false);
  });

  it('renders a custom weight with Arabic-Indic digits and the كجم unit', () => {
    expect(formatApproxWeightKg(0.28)).toBe('٠٫٢٨ كجم');
  });

  it('rounds a custom weight to the nearest 10 g', () => {
    // 0.284 → 0.28, 0.286 → 0.29.
    expect(formatApproxWeightKg(0.284)).toBe('٠٫٢٨ كجم');
    expect(formatApproxWeightKg(0.286)).toBe('٠٫٢٩ كجم');
  });

  it('returns an empty string for a non-positive or non-finite weight', () => {
    expect(formatApproxWeightKg(0)).toBe('');
    expect(formatApproxWeightKg(-1)).toBe('');
    expect(formatApproxWeightKg(Number.NaN)).toBe('');
  });

  it('labels a preset line with its pack name and a custom line with ≈ weight', () => {
    expect(formatWeighedLineLabel(1)).toBe(formatPackLabel(1));
    expect(formatWeighedLineLabel(0.28)).toBe('≈ ٠٫٢٨ كجم');
  });
});

/** The API stores unit strings (`Piece` / `Kg`); the UI shows them in Arabic. */
describe('unit labels', () => {
  it('maps the API unit strings to their Arabic display labels', () => {
    expect(formatUnitLabel('Kg')).toBe('كجم');
    expect(formatUnitLabel('kg')).toBe('كجم');
    expect(formatUnitLabel('Piece')).toBe('قطعة');
    expect(formatUnitLabel('Liter')).toBe('لتر');
  });

  it('falls through an unknown unit and handles empty input', () => {
    expect(formatUnitLabel('Dozen')).toBe('Dozen');
    expect(formatUnitLabel(null)).toBe('');
    expect(formatUnitLabel('  ')).toBe('');
  });

  it('renders the per-unit price with the Arabic unit', () => {
    expect(formatPricePerUnit(180, 'Kg')).toBe(`${formatEgp(180)} / كجم`);
    expect(formatPricePerUnit(5, 'Piece')).toBe(`${formatEgp(5)} / قطعة`);
  });
});
