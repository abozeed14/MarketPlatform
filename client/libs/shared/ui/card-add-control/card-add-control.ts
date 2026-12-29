import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { LucideAngularModule, Minus, Plus } from 'lucide-angular';
import { provideIcons } from '../lucide-icons';

/** How long the expanded stepper stays open after the last tap. */
const AUTO_COLLAPSE_MS = 10_000;

/**
 * The product card's add control, drawn *on top of* the product image.
 *
 * Three states, all in the same bottom corner of the image:
 *  1. a compact `+` while the current selection is not in the cart;
 *  2. a full-image-width `−  value  +` bar once the shopper adds, where every
 *     further tap adjusts the cart by one more unit of that same selection;
 *  3. ten seconds after the last tap the bar falls back to a compact chip that
 *     shows the value instead of `+`; tapping it reopens the stepper.
 *
 * The control never computes money or weight: the value it shows is always the
 * parent's (the cart is the source of truth). It only owns "expanded or not".
 */
@Component({
  selector: 'mp-card-add-control',
  imports: [LucideAngularModule],
  providers: [provideIcons({ Minus, Plus })],
  templateUrl: './card-add-control.html',
  styleUrl: './card-add-control.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-expanded]': 'expanded()',
  },
})
export class CardAddControl {
  /** The cart's quantity for the card's current selection. */
  readonly quantity = input(0);
  /** The highest quantity the next `+` may reach. */
  readonly max = input(99);
  /** The value shown on the chip/stepper, e.g. `١ كيلو` or `١٠٠ جنيه`. */
  readonly valueLabel = input('');
  readonly disabled = input(false);
  /** Accessible group label, e.g. the product name. */
  readonly label = input('الكمية');
  /**
   * Changes when the card's selection changes (weight tile / mode / amount); the
   * control then collapses back to the `+` state for the new selection.
   */
  readonly resetKey = input(0);

  /** The desired absolute quantity for the current selection. */
  readonly quantityChange = output<number>();

  protected readonly expanded = signal(false);
  protected readonly hasValue = computed(() => this.quantity() > 0);
  protected readonly canIncrement = computed(
    () => !this.disabled() && this.quantity() < this.max(),
  );
  protected readonly canAdd = computed(() => !this.disabled() && this.max() > 0);

  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastKey: number | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearTimer());

    // Collapse whenever the card's selection changes to a different pack/mode.
    effect(() => {
      const key = this.resetKey();
      if (this.lastKey === null) {
        this.lastKey = key;
        return;
      }
      if (key === this.lastKey) return;
      this.lastKey = key;
      this.collapse();
    });

    // A line that falls back to zero always returns to the compact `+`.
    effect(() => {
      if (this.quantity() <= 0) this.expanded.set(false);
    });
  }

  protected add(): void {
    if (!this.canAdd()) return;
    this.expanded.set(true);
    this.restartTimer();
    this.quantityChange.emit(Math.min(this.max(), Math.max(1, this.quantity() + 1)));
  }

  protected increment(): void {
    if (!this.canIncrement()) return;
    this.restartTimer();
    this.quantityChange.emit(Math.min(this.max(), this.quantity() + 1));
  }

  protected decrement(): void {
    if (this.disabled()) return;
    this.restartTimer();
    this.quantityChange.emit(Math.max(0, this.quantity() - 1));
  }

  protected reopen(): void {
    if (this.disabled()) return;
    this.expanded.set(true);
    this.restartTimer();
  }

  private restartTimer(): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.expanded.set(false);
    }, AUTO_COLLAPSE_MS);
  }

  private collapse(): void {
    this.clearTimer();
    this.expanded.set(false);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
