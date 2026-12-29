import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PricingType, ProductDto, ProductUnit } from '@shared/data-access';
import { ProductRail } from './product-rail';

function product(id: number, pricingType: PricingType): ProductDto {
  return {
    id,
    categoryId: 1,
    categoryNameAr: 'تصنيف تجريبي',
    nameAr: `منتج ${id}`,
    nameEn: null,
    description: null,
    imageUrl: null,
    pricingType,
    unit: pricingType === PricingType.Weighed ? ProductUnit.Kg : ProductUnit.Piece,
    pricePerUnit: 10,
    isActive: true,
    isAvailable: true,
    isFeatured: false,
    discountPercent: null,
    discountedPrice: null,
    weightOptions:
      pricingType === PricingType.Weighed
        ? [{ weightKg: 1, isActive: true, estimatedPrice: 10 }]
        : [],
    minWeightKg: null,
    maxWeightKg: null,
  };
}

/**
 * A section renders two rows — fixed/piece products above, weighed products
 * below — and never mixes the two pricing types in one row.
 */
describe('ProductRail', () => {
  async function create(products: readonly ProductDto[]): Promise<ComponentFixture<ProductRail>> {
    await TestBed.configureTestingModule({ imports: [ProductRail] }).compileComponents();
    const fixture = TestBed.createComponent(ProductRail);
    fixture.componentRef.setInput('title', 'منتجات مميزة');
    fixture.componentRef.setInput('products', products);
    fixture.detectChanges();
    return fixture;
  }

  const element = (fixture: ComponentFixture<ProductRail>) => fixture.nativeElement as HTMLElement;

  it('renders nothing at all for an empty section', async () => {
    const fixture = await create([]);
    const root = element(fixture);

    expect(root.querySelector('.rail-title')).toBeNull();
    expect(root.querySelector('mp-rail-track')).toBeNull();
  });

  it('splits a mixed section into a fixed row and a weighed row', async () => {
    const fixture = await create([
      product(1, PricingType.Fixed),
      product(2, PricingType.Weighed),
      product(3, PricingType.Fixed),
    ]);
    const root = element(fixture);
    const tracks = root.querySelectorAll('mp-rail-track');

    expect(tracks.length).toBe(2);
    // Row one holds the two fixed products, row two the weighed one.
    expect(tracks[0].querySelectorAll('mp-product-card').length).toBe(2);
    expect(tracks[1].querySelectorAll('mp-product-card').length).toBe(1);
    // One section title and no sub-headings between the rows.
    expect(root.querySelectorAll('.rail-title').length).toBe(1);
  });

  it('renders a single row when the section holds one pricing type', async () => {
    const fixture = await create([
      product(1, PricingType.Fixed),
      product(2, PricingType.Fixed),
    ]);
    const root = element(fixture);
    const tracks = root.querySelectorAll('mp-rail-track');

    expect(tracks.length).toBe(1);
    expect(tracks[0].querySelectorAll('mp-product-card').length).toBe(2);
  });

  it('renders the weighed row on its own when no fixed product exists', async () => {
    const fixture = await create([product(9, PricingType.Weighed)]);
    const root = element(fixture);
    const tracks = root.querySelectorAll('mp-rail-track');

    expect(tracks.length).toBe(1);
    expect(tracks[0].querySelectorAll('mp-product-card').length).toBe(1);
  });
});
