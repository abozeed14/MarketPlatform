import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SelectControl, SelectOption, SelectVariant } from './select-control';

const OPTIONS: readonly SelectOption[] = [
  { value: '1', label: 'الأكثر طلبًا' },
  { value: '2', label: 'السعر من الأقل' },
  { value: '3', label: 'السعر من الأعلى' },
];

describe('SelectControl', () => {
  async function create(
    value: string | number = '',
    variant: SelectVariant = 'field',
  ): Promise<ComponentFixture<SelectControl>> {
    await TestBed.configureTestingModule({ imports: [SelectControl] }).compileComponents();
    const fixture = TestBed.createComponent(SelectControl);
    fixture.componentRef.setInput('options', OPTIONS);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('variant', variant);
    fixture.detectChanges();
    return fixture;
  }

  function open(fixture: ComponentFixture<SelectControl>): void {
    (fixture.nativeElement.querySelector('.trigger') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  it('shows the selected option label on the trigger', async () => {
    const fixture = await create('2');

    expect((fixture.nativeElement as HTMLElement).querySelector('.value')?.textContent?.trim()).toBe(
      'السعر من الأقل',
    );
  });

  it('falls back to the placeholder when nothing matches', async () => {
    const fixture = await create('');
    const value = (fixture.nativeElement as HTMLElement).querySelector('.value');

    expect(value?.textContent?.trim()).toBe('اختر');
    expect(value?.classList.contains('is-placeholder')).toBe(true);
  });

  it('opens a styled list and marks the active option', async () => {
    const fixture = await create('2');
    expect((fixture.nativeElement as HTMLElement).querySelector('.menu')).toBeNull();

    open(fixture);
    const element = fixture.nativeElement as HTMLElement;

    const options = element.querySelectorAll('.opt');
    expect(options.length).toBe(3);
    expect(element.querySelector('.menu')?.getAttribute('role')).toBe('listbox');
    expect((options[1] as HTMLElement).classList.contains('on')).toBe(true);
    expect((options[1] as HTMLElement).getAttribute('aria-selected')).toBe('true');
    expect((options[0] as HTMLElement).getAttribute('aria-selected')).toBe('false');
  });

  it('matches a numeric value (a zone id) against the string options', async () => {
    const fixture = await create(2);
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.value')?.textContent?.trim()).toBe('السعر من الأقل');

    open(fixture);
    const options = element.querySelectorAll('.opt');
    expect((options[1] as HTMLElement).classList.contains('on')).toBe(true);
    expect((options[1] as HTMLElement).getAttribute('aria-selected')).toBe('true');
  });

  it('emits the chosen value and closes', async () => {
    const fixture = await create('1');
    const emitted: string[] = [];
    fixture.componentInstance.valueChange.subscribe((value) => emitted.push(value));

    open(fixture);
    (fixture.nativeElement as HTMLElement).querySelectorAll('.opt')[2]?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    fixture.detectChanges();

    expect(emitted).toEqual(['3']);
    expect((fixture.nativeElement as HTMLElement).querySelector('.menu')).toBeNull();
  });

  it('does not emit when the already-selected option is chosen', async () => {
    const fixture = await create('1');
    const emitted: string[] = [];
    fixture.componentInstance.valueChange.subscribe((value) => emitted.push(value));

    open(fixture);
    (fixture.nativeElement as HTMLElement).querySelectorAll('.opt')[0]?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );

    expect(emitted).toEqual([]);
  });

  it('closes on an outside tap without emitting', async () => {
    const fixture = await create('1');
    const emitted: string[] = [];
    fixture.componentInstance.valueChange.subscribe((value) => emitted.push(value));

    open(fixture);
    (fixture.nativeElement as HTMLElement).querySelector('.scrim')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.menu')).toBeNull();
    expect(emitted).toEqual([]);
  });

  it('closes on Escape', async () => {
    const fixture = await create('1');
    open(fixture);

    (fixture.nativeElement as HTMLElement)
      .querySelector('.menu')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.menu')).toBeNull();
  });

  it('marks the trigger invalid and exposes the field id', async () => {
    await TestBed.configureTestingModule({ imports: [SelectControl] }).compileComponents();
    const fixture = TestBed.createComponent(SelectControl);
    fixture.componentRef.setInput('options', OPTIONS);
    fixture.componentRef.setInput('value', '');
    fixture.componentRef.setInput('invalid', true);
    fixture.componentRef.setInput('controlId', 'fZone');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.classList.contains('is-invalid')).toBe(true);
    expect(host.querySelector('.trigger')?.id).toBe('fZone');
  });

  it('fills the chip trigger with the brand orange when emphasised', async () => {
    const fixture = await create('1', 'chip');
    fixture.componentRef.setInput('emphasis', true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.classList.contains('variant-chip')).toBe(true);
    expect(host.classList.contains('is-emphasised')).toBe(true);
  });
});
