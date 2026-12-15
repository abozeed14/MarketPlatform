import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PricingType, ProductDto } from '@shared/data-access';
import { formatEgp } from '@shared/utils';
import { CustomAmountSelection, CustomAmountSheet } from './custom-amount-sheet';

/** جبنة رومي at exactly 100 ج.م/kg, so amounts map to round weights. */
const cheese: ProductDto = {
  id: 7,
  categoryId: 3,
  categoryNameAr: 'ألبان وأجبان',
  nameAr: 'جبنة رومي',
  nameEn: null,
  description: null,
  imageUrl: null,
  pricingType: PricingType.Weighed,
  unit: 'Kg',
  pricePerUnit: 100,
  isActive: true,
  isAvailable: true,
  isFeatured: false,
  discountPercent: null,
  discountedPrice: null,
  weightOptions: [
    { weightKg: 0.25, isActive: true, estimatedPrice: 25 },
    { weightKg: 0.5, isActive: true, estimatedPrice: 50 },
    { weightKg: 1, isActive: true, estimatedPrice: 100 },
    { weightKg: 2, isActive: true, estimatedPrice: 200 },
  ],
  minWeightKg: null,
  maxWeightKg: null,
};

/** A discounted weighed product — the amount must divide by the discounted price. */
const discounted: ProductDto = {
  ...cheese,
  id: 8,
  pricePerUnit: 100,
  discountPercent: 20,
  discountedPrice: 80,
  weightOptions: [{ weightKg: 1, isActive: true, estimatedPrice: 80 }],
};

describe('CustomAmountSheet', () => {
  async function create(product: ProductDto | null): Promise<ComponentFixture<CustomAmountSheet>> {
    await TestBed.configureTestingModule({ imports: [CustomAmountSheet] }).compileComponents();
    const fixture = TestBed.createComponent(CustomAmountSheet);
    fixture.componentRef.setInput('product', product);
    fixture.detectChanges();
    return fixture;
  }

  function typeAmount(fixture: ComponentFixture<CustomAmountSheet>, value: string): void {
    const input = (fixture.nativeElement as HTMLElement).querySelector(
      '#customAmount',
    ) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('renders nothing until a product is supplied', async () => {
    const fixture = await create(null);
    expect((fixture.nativeElement as HTMLElement).querySelector('.sheet')).toBeNull();
  });

  it('shows the product, its per-kg price and the preset packs', async () => {
    const fixture = await create(cheese);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.sheet h3')?.textContent?.trim()).toBe('جبنة رومي');
    expect(element.querySelector('.perkg')?.textContent).toContain('كجم');
    expect(element.querySelectorAll('.pack').length).toBe(4);
  });

  it('converts a typed amount into an approximate weight and estimated total', async () => {
    const fixture = await create(cheese);
    const element = fixture.nativeElement as HTMLElement;

    typeAmount(fixture, '50');

    // 50 ÷ 100 = 0.5 kg exactly.
    expect(element.querySelector('.preview-weight')?.textContent).toContain('≈ ٠٫٥ كجم');
    expect(element.querySelector('.preview-total')?.textContent).toContain(formatEgp(50));
    expect(element.querySelector('.err')).toBeNull();
    expect((element.querySelector('.btn.green') as HTMLButtonElement).disabled).toBe(false);
  });

  it('accepts Arabic-Indic digits in the amount field', async () => {
    const fixture = await create(cheese);
    const element = fixture.nativeElement as HTMLElement;

    typeAmount(fixture, '٥٠');

    expect(element.querySelector('.preview-weight')?.textContent).toContain('≈ ٠٫٥ كجم');
  });

  it('turns a quick-amount chip into the same converted weight', async () => {
    const fixture = await create(cheese);
    const element = fixture.nativeElement as HTMLElement;

    (element.querySelectorAll('.quickchip')[0] as HTMLButtonElement).click();
    fixture.detectChanges();

    // 20 ÷ 100 = 0.2 kg.
    expect(element.querySelector('.preview-weight')?.textContent).toContain('≈ ٠٫٢ كجم');
  });

  it('divides the amount by the discounted per-kg price', async () => {
    const fixture = await create(discounted);
    const element = fixture.nativeElement as HTMLElement;

    typeAmount(fixture, '50');

    // 50 ÷ discounted 80 = 0.625 → 0.63 kg (nearest 10 g).
    expect(element.querySelector('.preview-weight')?.textContent).toContain('≈ ٠٫٦٣ كجم');
  });

  it('rejects a zero amount with a clear Arabic message and a disabled add', async () => {
    const fixture = await create(cheese);
    const element = fixture.nativeElement as HTMLElement;

    typeAmount(fixture, '0');

    expect(element.querySelector('.err')?.textContent).toContain('أكبر من صفر');
    expect((element.querySelector('.btn.green') as HTMLButtonElement).disabled).toBe(true);
  });

  it('rejects an amount below the minimum weight', async () => {
    // 5 ÷ 100 = 0.05 kg, below the 0.1 kg default minimum.
    const fixture = await create(cheese);
    const element = fixture.nativeElement as HTMLElement;

    typeAmount(fixture, '5');

    expect(element.querySelector('.err')?.textContent).toContain('صغير');
    expect((element.querySelector('.btn.green') as HTMLButtonElement).disabled).toBe(true);
  });

  it('rejects an amount above the maximum weight', async () => {
    // 2000 ÷ 100 = 20 kg, above the 10 kg default maximum.
    const fixture = await create(cheese);
    const element = fixture.nativeElement as HTMLElement;

    typeAmount(fixture, '2000');

    expect(element.querySelector('.err')?.textContent).toContain('كبير');
    expect((element.querySelector('.btn.green') as HTMLButtonElement).disabled).toBe(true);
  });

  it('honours the product-provided min/max bounds', async () => {
    const bounded: ProductDto = { ...cheese, minWeightKg: 1, maxWeightKg: 3 };
    const fixture = await create(bounded);
    const element = fixture.nativeElement as HTMLElement;

    // 50 ÷ 100 = 0.5 kg, below the configured 1 kg minimum.
    typeAmount(fixture, '50');
    expect(element.querySelector('.err')).toBeTruthy();

    // 200 ÷ 100 = 2 kg, inside the configured range.
    typeAmount(fixture, '200');
    expect(element.querySelector('.err')).toBeNull();
    expect(element.querySelector('.preview-weight')?.textContent).toContain('≈ ٢ كجم');
  });

  it('emits the chosen preset weight from the add button', async () => {
    const fixture = await create(cheese);
    const element = fixture.nativeElement as HTMLElement;
    const added: CustomAmountSelection[] = [];
    fixture.componentInstance.added.subscribe((value) => added.push(value));

    (element.querySelector('.pack') as HTMLButtonElement).click();
    fixture.detectChanges();
    (element.querySelector('.btn.green') as HTMLButtonElement).click();

    // First preset is 0.25 kg.
    expect(added).toEqual([{ productId: 7, weightKg: 0.25 }]);
  });

  it('emits the converted custom weight from the add button', async () => {
    const fixture = await create(cheese);
    const element = fixture.nativeElement as HTMLElement;
    const added: CustomAmountSelection[] = [];
    fixture.componentInstance.added.subscribe((value) => added.push(value));

    typeAmount(fixture, '50');
    (element.querySelector('.btn.green') as HTMLButtonElement).click();

    expect(added).toEqual([{ productId: 7, weightKg: 0.5 }]);
  });

  it('clears the amount when the product changes', async () => {
    const fixture = await create(cheese);
    typeAmount(fixture, '50');
    expect((fixture.nativeElement as HTMLElement).querySelector('.preview-weight')).toBeTruthy();

    fixture.componentRef.setInput('product', discounted);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.preview-weight')).toBeNull();
  });
});
