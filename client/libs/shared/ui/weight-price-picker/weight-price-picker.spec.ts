import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PricingType, ProductDto } from '@shared/data-access';
import { WeightPricePicker } from './weight-price-picker';
import { WeightPricePick } from './weighed-selection';

function product(overrides: Partial<ProductDto> = {}): ProductDto {
  return {
    id: 1,
    categoryId: 10,
    categoryNameAr: 'تصنيف تجريبي',
    nameAr: 'جبنة رومي',
    nameEn: null,
    description: null,
    imageUrl: null,
    pricingType: PricingType.Weighed,
    unit: 'Kg',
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

describe('WeightPricePicker', () => {
  async function create(
    item: ProductDto,
    pick: WeightPricePick | null = null,
  ): Promise<ComponentFixture<WeightPricePicker>> {
    await TestBed.configureTestingModule({ imports: [WeightPricePicker] }).compileComponents();
    const fixture = TestBed.createComponent(WeightPricePicker);
    fixture.componentRef.setInput('product', item);
    fixture.componentRef.setInput('pick', pick);
    fixture.detectChanges();
    return fixture;
  }

  const root = (fixture: ComponentFixture<WeightPricePicker>) =>
    fixture.nativeElement as HTMLElement;

  it('offers both modes and starts on the 1 kg preset tile', async () => {
    const fixture = await create(product());
    const element = root(fixture);

    const modes = element.querySelectorAll('.wp-mode');
    expect(modes.length).toBe(2);
    expect((modes[0] as HTMLElement).classList.contains('on')).toBe(true);
    expect(element.querySelectorAll('.wp-tile').length).toBe(4);
    expect(element.querySelector('.wp-tile.on')?.textContent?.trim()).toBe('١ كيلو');
  });

  it('converts a preset to its equivalent amount when switching to price mode', async () => {
    const fixture = await create(product());
    const emitted: WeightPricePick[] = [];
    fixture.componentInstance.pickChange.subscribe((value) => emitted.push(value));

    (root(fixture).querySelectorAll('.wp-mode')[1] as HTMLButtonElement).click();

    expect(emitted).toEqual([{ mode: 'price', presetWeightKg: 1, amountText: '180' }]);
  });

  it('emits a normalized amount on input (Arabic-Indic digits become Latin)', async () => {
    const fixture = await create(product(), { mode: 'price', presetWeightKg: 1, amountText: '' });
    const emitted: WeightPricePick[] = [];
    fixture.componentInstance.pickChange.subscribe((value) => emitted.push(value));

    const input = root(fixture).querySelector('.wp-input') as HTMLInputElement;
    input.value = '٥٠';
    input.dispatchEvent(new Event('input'));

    expect(emitted).toEqual([{ mode: 'price', presetWeightKg: 1, amountText: '50' }]);
  });

  it('fills the amount from a quick-amount chip', async () => {
    const fixture = await create(product(), { mode: 'price', presetWeightKg: 1, amountText: '' });
    const emitted: WeightPricePick[] = [];
    fixture.componentInstance.pickChange.subscribe((value) => emitted.push(value));

    (root(fixture).querySelector('.wp-chip') as HTMLButtonElement).click();

    expect(emitted).toEqual([{ mode: 'price', presetWeightKg: 1, amountText: '20' }]);
  });

  it('shows the live approximate weight in price mode', async () => {
    const fixture = await create(product(), { mode: 'price', presetWeightKg: 1, amountText: '90' });
    const status = root(fixture).querySelector('.wp-status') as HTMLElement;

    expect(status.textContent).toContain('الوزن التقريبي');
    expect(status.textContent).toContain('٠٫٥ كجم');
  });

  it('shows an inline error and no result for an amount below the minimum weight', async () => {
    const fixture = await create(product(), { mode: 'price', presetWeightKg: 1, amountText: '1' });
    const status = root(fixture).querySelector('.wp-status') as HTMLElement;

    expect(status.classList.contains('err')).toBe(true);
    expect(status.textContent).toContain('أقل وزن');
    expect(status.textContent).not.toContain('الوزن التقريبي');
  });

  it('hides the mode switch and starts in price mode when no preset is offered', async () => {
    const noPacks = product({
      weightOptions: [{ weightKg: 1, isActive: false, estimatedPrice: 180 }],
    });
    const fixture = await create(noPacks);
    const element = root(fixture);

    expect(element.querySelectorAll('.wp-mode').length).toBe(0);
    expect(element.querySelector('.wp-input')).toBeTruthy();
    expect(element.querySelectorAll('.wp-tile').length).toBe(0);
  });
});
