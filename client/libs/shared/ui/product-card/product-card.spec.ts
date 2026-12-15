import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PricingType, ProductDto } from '@shared/data-access';
import { formatEgp, formatPackLabel } from '@shared/utils';
import { ProductCard } from './product-card';

const fixedProduct: ProductDto = {
  id: 1,
  categoryId: 10,
  categoryNameAr: 'تصنيف تجريبي',
  nameAr: 'منتج تجريبي',
  nameEn: null,
  description: null,
  imageUrl: null,
  pricingType: PricingType.Fixed,
  unit: 'Piece',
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

const weighedProduct: ProductDto = {
  ...fixedProduct,
  id: 2,
  pricingType: PricingType.Weighed,
  unit: 'Kg',
  pricePerUnit: 30,
  weightOptions: [
    { weightKg: 0.5, isActive: true, estimatedPrice: 15 },
    { weightKg: 1, isActive: false, estimatedPrice: 30 },
  ],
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
  unit: 'Kg',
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
    selectedWeightKg: number | null = null,
  ): Promise<ComponentFixture<ProductCard>> {
    await TestBed.configureTestingModule({ imports: [ProductCard] }).compileComponents();
    const fixture = TestBed.createComponent(ProductCard);
    fixture.componentRef.setInput('product', product);
    fixture.componentRef.setInput('selectedWeightKg', selectedWeightKg);
    fixture.detectChanges();
    return fixture;
  }

  it('shows the API price and a graceful non-image state for a fixed product', async () => {
    const fixture = await create(fixedProduct);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.pimg-empty')).toBeTruthy();
    expect(element.querySelector('img')).toBeNull();
    expect(element.querySelector('.pprice')?.textContent?.trim()).toBe(formatEgp(12.5));
    expect(element.querySelector('.punit')?.textContent).toContain('قطعة');
    expect(element.querySelector('.pestimate')).toBeNull();
    expect(element.querySelector('.packs')).toBeNull();
    expect(element.querySelector('.pack-custom')).toBeNull();
  });

  it('keeps the price and its unit in one non-wrapping group', async () => {
    const fixture = await create(weighedPresets);
    const element = fixture.nativeElement as HTMLElement;

    const base = element.querySelector('.pbase') as HTMLElement;
    expect(base).toBeTruthy();
    // The unit lives inside the same group as the amount — it can never wrap
    // onto a line of its own.
    expect(base.querySelector('.pprice')?.textContent?.trim()).toBe(formatEgp(180));
    expect(base.querySelector('.punit')?.textContent).toContain('كجم');
  });

  it('offers only active preset weights, preselects one and never asks for a weight first', async () => {
    const fixture = await create(weighedProduct);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('.pack').length).toBe(1);
    expect(element.querySelector('.pack.on')).toBeTruthy();
    expect(element.querySelector('.pestimate-val')?.textContent).toContain(formatEgp(15));
    expect((element.querySelector('.add') as HTMLButtonElement).disabled).toBe(false);
    expect(element.querySelector('.pack-custom')?.textContent).toContain('بمبلغ معين');
  });

  it('preselects 1 kg and shows its estimate once', async () => {
    const fixture = await create(weighedPresets);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('.pack').length).toBe(4);
    expect(element.querySelector('.pack.on')?.textContent?.trim()).toBe(formatPackLabel(1));
    expect(element.querySelector('.pestimate-val')?.textContent).toContain(formatEgp(180));
  });

  it('adds a weighed product in one tap with the preselected weight', async () => {
    const fixture = await create(weighedPresets);
    const element = fixture.nativeElement as HTMLElement;
    const weights: number[] = [];
    const quantities: number[] = [];
    fixture.componentInstance.weightChange.subscribe((value) => weights.push(value));
    fixture.componentInstance.quantityChange.subscribe((value) => quantities.push(value));

    (element.querySelector('.add') as HTMLButtonElement).click();

    expect(weights).toEqual([1]);
    expect(quantities).toEqual([1]);
  });

  it('emits the chosen weight and moves the single estimate with it', async () => {
    const fixture = await create(weighedPresets, 0.25);
    const element = fixture.nativeElement as HTMLElement;
    const emitted: number[] = [];
    fixture.componentInstance.weightChange.subscribe((value) => emitted.push(value));

    expect(element.querySelector('.pack.on')?.textContent?.trim()).toBe(formatPackLabel(0.25));
    expect(element.querySelector('.pestimate-val')?.textContent).toContain(formatEgp(45));

    (element.querySelector('.pack') as HTMLButtonElement).click();
    expect(emitted).toEqual([0.25]);
  });

  it('asks the parent to open the custom-amount control from the weighed chip', async () => {
    const fixture = await create(weighedPresets);
    const element = fixture.nativeElement as HTMLElement;
    const asked: ProductDto[] = [];
    fixture.componentInstance.customAmount.subscribe((value) => asked.push(value));
    const opened: ProductDto[] = [];
    fixture.componentInstance.open.subscribe((value) => opened.push(value));

    (element.querySelector('.pack-custom') as HTMLButtonElement).click();

    expect(asked.map((product) => product.id)).toEqual([4]);
    // Tapping the chip never bubbles up to "open product".
    expect(opened).toEqual([]);
  });

  it('scales a custom weight estimate from the discounted per-kg price', async () => {
    // 0.28 kg is not a preset, so the card must scale the API per-kg price.
    const fixture = await create(weighedOffer, 0.28);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.pestimate-val')?.textContent).toContain(
      formatEgp(Math.round(80 * 0.28 * 100) / 100),
    );
    // The undiscounted 100 ج.م/كجم price must not leak into the estimate.
    expect(element.querySelector('.pestimate-val')?.textContent).not.toContain(formatEgp(28));
  });

  it('leads with the server-computed discounted price and shows the original struck through', async () => {
    const fixture = await create(offerProduct);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.pprice')?.textContent?.trim()).toBe(formatEgp(75));
    expect(element.querySelector('.pprice-old')?.textContent?.trim()).toBe(formatEgp(100));
  });

  it('propagates the quantity action from the inner stepper', async () => {
    const fixture = await create(fixedProduct);
    const emitted: number[] = [];
    fixture.componentInstance.quantityChange.subscribe((value) => emitted.push(value));

    ((fixture.nativeElement as HTMLElement).querySelector('.add') as HTMLButtonElement).click();

    expect(emitted).toEqual([1]);
  });
});
