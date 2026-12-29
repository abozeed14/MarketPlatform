import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PricingType, ProductDto, ProductUnit, SelectionMode } from '@shared/data-access';
import { formatAmount, formatCompactPackLabel, formatEgp, formatWeightKgLabel } from '@shared/utils';
import { ProductCard, ProductCardQuantityChange, ProductLineSnapshot } from './product-card';

const fixedProduct: ProductDto = {
  id: 1,
  categoryId: 10,
  categoryNameAr: 'تصنيف تجريبي',
  nameAr: 'منتج تجريبي',
  nameEn: null,
  description: null,
  imageUrl: null,
  pricingType: PricingType.Fixed,
  unit: ProductUnit.Piece,
  pricePerUnit: 12.5,
  isActive: true,
  isAvailable: true,
  isFeatured: false,
  discountPercent: null,
  discountedPrice: null,
  weightOptions: [],
  minWeightKg: null,
  maxWeightKg: null,
};

const offerProduct: ProductDto = {
  ...fixedProduct,
  id: 3,
  pricePerUnit: 100,
  discountPercent: 25,
  discountedPrice: 75,
};

/** The shape the catalog API returns for a weighed product (four presets). */
const weighedPresets: ProductDto = {
  ...fixedProduct,
  id: 4,
  pricingType: PricingType.Weighed,
  unit: ProductUnit.Kg,
  pricePerUnit: 180,
  weightOptions: [
    { weightKg: 0.25, isActive: true, estimatedPrice: 45 },
    { weightKg: 0.5, isActive: true, estimatedPrice: 90 },
    { weightKg: 1, isActive: true, estimatedPrice: 180 },
    { weightKg: 2, isActive: true, estimatedPrice: 360 },
  ],
};

/** A weighed product with a server discount — the per-kg price used to scale. */
const weighedOffer: ProductDto = {
  ...weighedPresets,
  id: 5,
  pricePerUnit: 100,
  discountPercent: 20,
  discountedPrice: 80,
  weightOptions: [
    { weightKg: 0.25, isActive: true, estimatedPrice: 20 },
    { weightKg: 1, isActive: true, estimatedPrice: 80 },
  ],
};

describe('ProductCard', () => {
  async function create(
    product: ProductDto,
    lines: readonly ProductLineSnapshot[] = [],
  ): Promise<ComponentFixture<ProductCard>> {
    await TestBed.configureTestingModule({ imports: [ProductCard] }).compileComponents();
    const fixture = TestBed.createComponent(ProductCard);
    fixture.componentRef.setInput('product', product);
    fixture.componentRef.setInput('lines', lines);
    fixture.detectChanges();
    return fixture;
  }

  const element = (fixture: ComponentFixture<ProductCard>) => fixture.nativeElement as HTMLElement;

  it('shows the API price and a graceful non-image state for a fixed product', async () => {
    const fixture = await create(fixedProduct);
    const root = element(fixture);

    expect(root.querySelector('.pimg-empty')).toBeTruthy();
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('.pprice')?.textContent?.trim()).toBe(formatEgp(12.5));
    expect(root.querySelector('.punit')?.textContent).toContain('قطعة');
    expect(root.querySelector('.pprice-old')).toBeNull();
    // A fixed product carries no weight/price control.
    expect(root.querySelector('mp-weight-price-picker')).toBeNull();
  });

  it('keeps the amount and its unit inside one non-wrapping group', async () => {
    const fixture = await create(weighedPresets);
    const base = element(fixture).querySelector('.pbase') as HTMLElement;

    expect(base).toBeTruthy();
    expect(base.querySelector('.pprice')?.textContent?.trim()).toBe(formatEgp(180));
    expect(base.querySelector('.punit')?.textContent).toContain('كجم');
  });

  it('leads with the server-computed discounted price and shows the original struck through', async () => {
    const fixture = await create(offerProduct);
    const root = element(fixture);

    expect(root.querySelector('.pprice')?.textContent?.trim()).toBe(formatEgp(75));
    expect(root.querySelector('.pprice-old')?.textContent?.trim()).toBe(formatEgp(100));
  });

  it('puts the inline weight/price control inside a weighed card and preselects 1 kg', async () => {
    const fixture = await create(weighedPresets);
    const root = element(fixture);

    expect(root.querySelector('mp-weight-price-picker')).toBeTruthy();
    expect(root.querySelectorAll('.wp-tile').length).toBe(4);
    // The narrow card shows the compact single-line tile labels.
    expect(root.querySelectorAll('.wp-tile')[0]?.textContent?.trim()).toBe(
      formatCompactPackLabel(0.25),
    );
    expect(root.querySelector('.wp-tile.on')?.textContent?.trim()).toBe(formatCompactPackLabel(1));
    expect(root.querySelector('.wp-status')?.textContent).toContain('السعر');
    expect(root.querySelector('.wp-status')?.textContent).toContain(formatAmount(180));
    expect((root.querySelector('.plus') as HTMLButtonElement).disabled).toBe(false);
  });

  it('adds a weighed product with the preselected weight in one tap', async () => {
    const fixture = await create(weighedPresets);
    const emitted: ProductCardQuantityChange[] = [];
    fixture.componentInstance.quantityChange.subscribe((value) => emitted.push(value));

    (element(fixture).querySelector('.plus') as HTMLButtonElement).click();

    expect(emitted).toEqual([
      { quantity: 1, weightKg: 1, selectionMode: SelectionMode.Weight, selectionUnitValue: 1 },
    ]);
  });

  it('adds a fixed product as a piece selection', async () => {
    const fixture = await create(fixedProduct);
    const emitted: ProductCardQuantityChange[] = [];
    fixture.componentInstance.quantityChange.subscribe((value) => emitted.push(value));

    (element(fixture).querySelector('.plus') as HTMLButtonElement).click();

    expect(emitted).toEqual([
      { quantity: 1, weightKg: null, selectionMode: SelectionMode.Piece, selectionUnitValue: 1 },
    ]);
  });

  it('shows the quantity of the line matching the selected weight only', async () => {
    // Two independent lines: 1 kg and a custom 0.28 kg. The card is on 1 kg.
    const fixture = await create(weighedPresets, [
      { weightKg: 1, quantity: 2, selectionMode: SelectionMode.Weight, selectionUnitValue: 1 },
      { weightKg: 0.28, quantity: 5, selectionMode: SelectionMode.Weight, selectionUnitValue: 0.28 },
    ]);
    const root = element(fixture);

    // With a value in the cart the control shows a chip (not the `+`) whose
    // label is the total weight of this selection: 1 kg × 2.
    expect(root.querySelector('.plus')).toBeNull();
    expect(root.querySelector('.chip')?.textContent?.trim()).toBe(formatWeightKgLabel(2));
  });

  it('sums every line for a fixed product', async () => {
    const fixture = await create(fixedProduct, [
      { weightKg: null, quantity: 3, selectionMode: SelectionMode.Piece, selectionUnitValue: 1 },
    ]);
    const root = element(fixture);

    expect(root.querySelector('.chip')?.textContent?.trim()).toBe(formatAmount(3));
  });

  it('resolves a custom-amount estimate from the discounted per-kg price', async () => {
    // Price mode at 20 ج.م against a discounted 80 ج.م/كجم → 0.25 kg.
    const fixture = await create(weighedOffer);
    fixture.componentRef.setInput('pick', { mode: 'price', presetWeightKg: 0.25, amountText: '20' });
    fixture.detectChanges();
    const root = element(fixture);

    expect(root.querySelector('.wp-input')).toBeTruthy();
    // The in-card result uses the compact label; the value carries the detail.
    expect(root.querySelector('.wp-status')?.textContent).toContain('الوزن');
    expect(root.querySelector('.wp-status')?.textContent).toContain('كجم');
  });

  it('propagates the pick change from the inner control', async () => {
    const fixture = await create(weighedPresets);
    const picks: { mode: string; presetWeightKg: number | null; amountText: string }[] = [];
    fixture.componentInstance.pickChange.subscribe((value) => picks.push(value));
    const root = element(fixture);

    // Tap the ¼ kg tile.
    (root.querySelectorAll('.wp-tile')[0] as HTMLButtonElement).click();

    expect(picks).toEqual([{ mode: 'weight', presetWeightKg: 0.25, amountText: '' }]);
  });
});
