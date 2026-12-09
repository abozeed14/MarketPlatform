import { ComponentFixture, TestBed } from '@angular/core/testing';
import { QuantityStepper } from './quantity-stepper';

describe('QuantityStepper', () => {
  async function create(quantity: number, max = 99): Promise<ComponentFixture<QuantityStepper>> {
    await TestBed.configureTestingModule({ imports: [QuantityStepper] }).compileComponents();
    const fixture = TestBed.createComponent(QuantityStepper);
    fixture.componentRef.setInput('quantity', quantity);
    fixture.componentRef.setInput('max', max);
    fixture.detectChanges();
    return fixture;
  }

  it('renders the collapsed + control at quantity 0', async () => {
    const fixture = await create(0);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.add')).toBeTruthy();
    expect(element.querySelector('.stepper')).toBeNull();
  });

  it('emits the first quantity when the + control is used', async () => {
    const fixture = await create(0);
    const emitted: number[] = [];
    fixture.componentInstance.quantityChange.subscribe((value) => emitted.push(value));

    (fixture.nativeElement.querySelector('.add') as HTMLButtonElement).click();

    expect(emitted).toEqual([1]);
  });

  it('expands into a minus / qty / plus stepper and animates on change', async () => {
    const fixture = await create(2);
    const element = fixture.nativeElement as HTMLElement;
    const emitted: number[] = [];
    fixture.componentInstance.quantityChange.subscribe((value) => emitted.push(value));

    expect(element.querySelector('.stepper')).toBeTruthy();
    expect(element.querySelector('.qty')?.textContent?.trim()).toBe('2');

    const buttons = element.querySelectorAll('.step');
    (buttons[1] as HTMLButtonElement).click();
    (buttons[0] as HTMLButtonElement).click();

    expect(emitted).toEqual([3, 1]);
    expect(element.querySelector('.qty')?.className).toContain('qty-pop');
  });

  it('never emits beyond the maximum', async () => {
    const fixture = await create(3, 3);
    const emitted: number[] = [];
    fixture.componentInstance.quantityChange.subscribe((value) => emitted.push(value));

    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('.step');
    (buttons[1] as HTMLButtonElement).click();

    expect(emitted).toEqual([3]);
  });
});
