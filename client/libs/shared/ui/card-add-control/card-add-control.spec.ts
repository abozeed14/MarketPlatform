import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CardAddControl } from './card-add-control';

/**
 * The card's add control has three states on the product image: the compact
 * `+`, the expanded `−  value  +` bar, and the collapsed value chip. It only
 * owns "expanded or not"; the quantity always comes from (and goes back to)
 * the parent, so these tests assert the emitted absolute quantities.
 */
describe('CardAddControl', () => {
  async function create(
    inputs: {
      quantity?: number;
      max?: number;
      valueLabel?: string;
      disabled?: boolean;
      label?: string;
      resetKey?: number;
    } = {},
  ): Promise<ComponentFixture<CardAddControl>> {
    await TestBed.configureTestingModule({ imports: [CardAddControl] }).compileComponents();
    const fixture = TestBed.createComponent(CardAddControl);
    fixture.componentRef.setInput('quantity', inputs.quantity ?? 0);
    fixture.componentRef.setInput('max', inputs.max ?? 99);
    fixture.componentRef.setInput('valueLabel', inputs.valueLabel ?? '');
    fixture.componentRef.setInput('disabled', inputs.disabled ?? false);
    fixture.componentRef.setInput('label', inputs.label ?? 'منتج تجريبي');
    fixture.componentRef.setInput('resetKey', inputs.resetKey ?? 0);
    fixture.detectChanges();
    return fixture;
  }

  const element = (fixture: ComponentFixture<CardAddControl>) => fixture.nativeElement as HTMLElement;

  it('starts as the compact + when the selection is not in the cart', async () => {
    const fixture = await create();
    const root = element(fixture);

    expect(root.querySelector('.plus')).toBeTruthy();
    expect(root.querySelector('.bar')).toBeNull();
    expect(root.querySelector('.chip')).toBeNull();
  });

  it('adds the first unit and expands into the stepper', async () => {
    const fixture = await create();
    const root = element(fixture);
    const emitted: number[] = [];
    fixture.componentInstance.quantityChange.subscribe((value) => emitted.push(value));

    (root.querySelector('.plus') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(emitted).toEqual([1]);
    expect(root.querySelector('.bar')).toBeTruthy();
  });

  it('adjusts the cart by one more unit of the same selection', async () => {
    const fixture = await create({ quantity: 2, valueLabel: '٢ كيلو' });
    const root = element(fixture);
    const emitted: number[] = [];
    fixture.componentInstance.quantityChange.subscribe((value) => emitted.push(value));

    // The chip reopens the stepper; then − / + adjust the absolute quantity.
    (root.querySelector('.chip') as HTMLButtonElement).click();
    fixture.detectChanges();

    const steps = root.querySelectorAll('.bar .step');
    (steps[1] as HTMLButtonElement).click();
    (steps[0] as HTMLButtonElement).click();

    expect(emitted).toEqual([3, 1]);
  });

  it('never increments past the maximum', async () => {
    const fixture = await create({ quantity: 3, max: 3 });
    const root = element(fixture);
    const emitted: number[] = [];
    fixture.componentInstance.quantityChange.subscribe((value) => emitted.push(value));

    (root.querySelector('.chip') as HTMLButtonElement).click();
    fixture.detectChanges();

    const plus = root.querySelector('.bar .step:last-child') as HTMLButtonElement;
    expect(plus.disabled).toBe(true);
    plus.click();

    expect(emitted).toEqual([]);
  });

  it('shows a collapsed chip with the value when there is a value', async () => {
    const fixture = await create({ quantity: 1, valueLabel: '١ كيلو' });
    const root = element(fixture);

    expect(root.querySelector('.plus')).toBeNull();
    expect(root.querySelector('.chip')?.textContent?.trim()).toBe('١ كيلو');
  });

  it('collapses back to the compact + when the card selection changes', async () => {
    const fixture = await create({ quantity: 1, valueLabel: '١ كيلو', resetKey: 0 });
    const root = element(fixture);

    (root.querySelector('.chip') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(root.querySelector('.bar')).toBeTruthy();

    fixture.componentRef.setInput('resetKey', 1);
    fixture.detectChanges();

    expect(root.querySelector('.bar')).toBeNull();
    expect(root.querySelector('.chip')).toBeTruthy();
  });

  it('auto-collapses ten seconds after the last tap, showing the value', async () => {
    const fixture = await create({ quantity: 2, valueLabel: '٢ كيلو' });

    vi.useFakeTimers();
    try {
      const root = element(fixture);
      (root.querySelector('.chip') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(root.querySelector('.bar')).toBeTruthy();

      vi.advanceTimersByTime(9_999);
      fixture.detectChanges();
      expect(root.querySelector('.bar')).toBeTruthy();

      vi.advanceTimersByTime(1);
      fixture.detectChanges();
      expect(root.querySelector('.bar')).toBeNull();
      expect(root.querySelector('.chip')?.textContent?.trim()).toBe('٢ كيلو');
    } finally {
      vi.useRealTimers();
    }
  });

  it('disables the + for a selection that cannot be added', async () => {
    const fixture = await create({ disabled: true });
    const root = element(fixture);

    expect((root.querySelector('.plus') as HTMLButtonElement).disabled).toBe(true);
  });

  it('labels the control actions in Arabic for assistive tech', async () => {
    const fixture = await create({ label: 'طماطم' });
    const root = element(fixture);

    expect((root.querySelector('.plus') as HTMLButtonElement).getAttribute('aria-label')).toContain(
      'طماطم',
    );
    expect((root.querySelector('.plus') as HTMLButtonElement).getAttribute('aria-label')).toContain(
      'إضافة',
    );
  });
});
