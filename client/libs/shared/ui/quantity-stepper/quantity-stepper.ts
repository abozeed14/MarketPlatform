import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { LucideAngularModule, Minus, Plus } from 'lucide-angular';
import { provideIcons } from '../lucide-icons';

export type StepperVariant = 'light' | 'dark';
export type StepperSize = 'default' | 'compact';

/**
 * Presentational quantity control.
 *
 * Collapsed to a single dark `+` button at quantity 0; otherwise a `−  qty  +`
 * stepper. The parent owns the quantity — this component only emits the desired
 * new value and never talks to the API or computes prices.
 *
 * Two sizes: `default` (cart, product details) and `compact` (~40px tall, the
 * product card's footer).
 */
@Component({
  selector: 'mp-quantity-stepper',
  imports: [LucideAngularModule],
  providers: [provideIcons({ Minus, Plus })],
  templateUrl: './quantity-stepper.html',
  styleUrl: './quantity-stepper.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'mp-stepper-host',
    '[class.variant-dark]': "variant() === 'dark'",
    '[class.variant-light]': "variant() === 'light'",
    '[class.size-compact]': "size() === 'compact'",
    '[class.is-collapsed]': 'collapsed()',
  },
})
export class QuantityStepper {
  /** Current quantity. `0` renders the collapsed `+` control. */
  readonly quantity = input(0);
  readonly max = input(99);
  readonly step = input(1);
  readonly variant = input<StepperVariant>('dark');
  readonly size = input<StepperSize>('default');
  readonly disabled = input(false);
  /** Accessible group label, e.g. the product name. */
  readonly label = input('الكمية');

  readonly quantityChange = output<number>();

  protected readonly collapsed = computed(() => this.quantity() <= 0);

  /**
   * Animation class for the number. Two identical keyframes per direction
   * (`-a` / `-b`) alternate so the animation restarts on every change.
   */
  protected readonly popClass = signal('');

  private previousQuantity = 0;
  private popToggle = 0;

  constructor() {
    effect(() => {
      const current = this.quantity();
      const previous = this.previousQuantity;
      this.previousQuantity = current;
      if (current === previous) {
        this.popClass.set('');
        return;
      }
      this.popToggle = (this.popToggle + 1) % 2;
      const suffix = this.popToggle === 0 ? 'a' : 'b';
      this.popClass.set(current > previous ? `qty-pop-up-${suffix}` : `qty-pop-down-${suffix}`);
    });
  }

  protected increment(): void {
    if (this.disabled()) return;
    this.quantityChange.emit(Math.min(this.max(), this.quantity() + this.step()));
  }

  protected decrement(): void {
    if (this.disabled()) return;
    this.quantityChange.emit(Math.max(0, this.quantity() - this.step()));
  }

  protected addFirst(): void {
    if (this.disabled()) return;
    this.quantityChange.emit(Math.min(this.max(), Math.max(1, this.step())));
  }
}
