import { PricingType, ProductDto, ProductUnit } from '@shared/data-access';
import {
  DEFAULT_MAX_WEIGHT_KG,
  DEFAULT_MIN_WEIGHT_KG,
  activeWeightOptions,
  amountToWeightKg,
  defaultPick,
  isPickValid,
  maxWeightKg,
  minWeightKg,
  normalizeAmountText,
  pickError,
  pickEstimatedTotal,
  pickResult,
  pickWeightKg,
  switchPickMode,
} from './weighed-selection';

function product(overrides: Partial<ProductDto> = {}): ProductDto {
  return {
    id: 1,
    categoryId: 10,
    categoryNameAr: 'تصنيف تجريبي',
    nameAr: 'منتج',
    nameEn: null,
    description: null,
    imageUrl: null,
    pricingType: PricingType.Weighed,
    unit: ProductUnit.Kg,
    pricePerUnit: 180,
    isActive: true,
    isAvailable: true,
    isFeatured: false,
    discountPercent: null,
    discountedPrice: null,
    weightOptions: [
      { weightKg: 0.25, isActive: true, estimatedPrice: 45 },
      { weightKg: 0.5, isActive: true, estimatedPrice: 90 },
      { weightKg: 1, isActive: true, estimatedPrice: 180 },
      { weightKg: 2, isActive: true, estimatedPrice: 360 },
    ],
    minWeightKg: null,
    maxWeightKg: null,
    ...overrides,
  };
}

/** A discounted weighed product: 80 ج.م/كجم despite a 100 ج.م list price. */
const offerProduct = product({
  pricePerUnit: 100,
  discountPercent: 20,
  discountedPrice: 80,
  weightOptions: [
    { weightKg: 0.25, isActive: true, estimatedPrice: 20 },
    { weightKg: 1, isActive: true, estimatedPrice: 80 },
  ],
});

describe('weighed-selection', () => {
  it('defaults to the 1 kg preset, falling back to the first when absent', () => {
    expect(defaultPick(product())).toEqual({ mode: 'weight', presetWeightKg: 1, amountText: '' });
    const withoutOne = product({
      weightOptions: [{ weightKg: 0.25, isActive: true, estimatedPrice: 45 }],
    });
    expect(defaultPick(withoutOne).presetWeightKg).toBe(0.25);
  });

  it('starts in price mode when no active preset is offered', () => {
    const noPacks = product({ weightOptions: [{ weightKg: 1, isActive: false, estimatedPrice: 180 }] });
    expect(activeWeightOptions(noPacks)).toEqual([]);
    expect(defaultPick(noPacks).mode).toBe('price');
  });

  it('resolves the weight of a pick: a preset or an amount converted per kg', () => {
    expect(pickWeightKg(product(), { mode: 'weight', presetWeightKg: 2, amountText: '' })).toBe(2);
    expect(pickWeightKg(product(), { mode: 'price', presetWeightKg: 1, amountText: '45' })).toBe(0.25);
  });

  it('converts an amount using the discounted per-kg price', () => {
    // 20 ج.م ÷ 80 ج.م/كجم = 0.25 kg. The list price (100) must not be used.
    expect(amountToWeightKg(offerProduct, '20')).toBe(0.25);
    // A preset pack keeps the API's own estimate.
    expect(pickEstimatedTotal(offerProduct, { mode: 'weight', presetWeightKg: 1, amountText: '' })).toBe(80);
    expect(pickEstimatedTotal(offerProduct, { mode: 'price', presetWeightKg: 1, amountText: '20' })).toBe(20);
  });

  it('falls back to the server default bounds when the product has none', () => {
    expect(minWeightKg(product())).toBe(DEFAULT_MIN_WEIGHT_KG);
    expect(maxWeightKg(product())).toBe(DEFAULT_MAX_WEIGHT_KG);
    expect(minWeightKg(product({ minWeightKg: 0.2, maxWeightKg: 5 }))).toBe(0.2);
    expect(maxWeightKg(product({ minWeightKg: 0.2, maxWeightKg: 5 }))).toBe(5);
  });

  it('rejects zero, negative and out-of-bounds amounts with a clear Arabic message', () => {
    const zero = { mode: 'price' as const, presetWeightKg: 1, amountText: '0' };
    expect(pickError(product(), zero)).toBe('المبلغ لازم يكون أكبر من صفر.');
    expect(isPickValid(product(), zero)).toBe(false);

    // 1 ج.م ÷ 180 ج.م/كجم ≈ 0.006 kg — below the 0.1 kg minimum.
    const tiny = { mode: 'price' as const, presetWeightKg: 1, amountText: '1' };
    expect(pickError(product(), tiny)).toContain('أقل وزن');

    // 100000 ج.م ÷ 180 ≈ 555 kg — above the 10 kg maximum.
    const huge = { mode: 'price' as const, presetWeightKg: 1, amountText: '100000' };
    expect(pickError(product(), huge)).toContain('أقصى وزن');
  });

  it('accepts an empty price field without showing an error', () => {
    expect(pickError(product(), { mode: 'price', presetWeightKg: 1, amountText: '' })).toBeNull();
  });

  it('uses the API bounds for the minimum error', () => {
    const bounded = product({ minWeightKg: 0.5 });
    // 45 ج.م ÷ 180 = 0.25 kg — below the product's own 0.5 kg minimum.
    expect(pickError(bounded, { mode: 'price', presetWeightKg: 1, amountText: '45' })).toContain('أقل وزن');
  });

  it('carries a choice across modes as its equivalent', () => {
    const toPrice = switchPickMode(
      product(),
      { mode: 'weight', presetWeightKg: 1, amountText: '' },
      'price',
    );
    expect(toPrice).toEqual({ mode: 'price', presetWeightKg: 1, amountText: '180' });

    const toWeight = switchPickMode(
      product(),
      { mode: 'price', presetWeightKg: 1, amountText: '50' },
      'weight',
    );
    // 50 ج.م ÷ 180 ≈ 0.28 kg → the nearest preset is ¼ kg.
    expect(toWeight).toEqual({ mode: 'weight', presetWeightKg: 0.25, amountText: '50' });
  });

  it('keeps a single numeral system and one optional decimal dot in the amount', () => {
    expect(normalizeAmountText('٥٠')).toBe('50');
    expect(normalizeAmountText('abc50.5')).toBe('50.5');
    expect(normalizeAmountText('5.0.5')).toBe('5.05');
    expect(normalizeAmountText('٥٠.٥')).toBe('50.5');
  });

  it('reports a result line for each mode', () => {
    expect(pickResult(product(), { mode: 'weight', presetWeightKg: 1, amountText: '' })).toEqual({
      label: 'السعر',
      value: '١٨٠ جنيه',
    });
    expect(pickResult(product(), { mode: 'price', presetWeightKg: 1, amountText: '90' })).toEqual({
      label: 'الوزن التقريبي',
      value: '٠٫٥ كجم',
    });
  });
});
