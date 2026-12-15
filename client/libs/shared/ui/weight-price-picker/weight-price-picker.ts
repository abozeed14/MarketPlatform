import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ProductDto } from '@shared/data-access';
import { formatAmount, formatCompactPackLabel } from '@shared/utils';
import {
  WeightMode,
  WeightPricePick,
  activeWeightOptions,
  defaultPick,
  normalizeAmountText,
  pickError,
  pickResult,
  presetLabel,
  switchPickMode,
} from './weighed-selection';

/** Quick-amount chips offered in price mode. */
const QUICK_AMOUNTS = [20, 50, 100] as const;

/** Instant amounts only; the API still owns every real price. */
const ESTIMATE_CAVEAT = 'سعر تقديري — السعر النهائي بيتحدد على الوزن الفعلي عند التغليف.';

let nextInputId = 0;

/**
 * The inline weight/price control for a weighed product.
 *
 * It lives *inside* the product card (and, larger, on the product-details
 * screen): a segmented control switches between preset packs and a custom EGP
 * amount, and the two modes share one reserved height so switching never makes
 * the card jump. Switching carries the choice over as its equivalent.
 *
 * Presentational and controlled: it renders the `pick` it is given and emits a
 * complete new pick on every interaction (`pickChange`). The parent owns and
 * persists that value. It never calls HTTP and never computes a cart total.
 */
@Component({
  selector: 'mp-weight-price-picker',
  templateUrl: './weight-price-picker.html',
  styleUrl: './weight-price-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.size-card]': "size() === 'card'",
    '[class.size-detail]': "size() === 'detail'",
  },
})
export class WeightPricePicker {
  readonly product = input.required<ProductDto>();
  /** The current choice, owned by the parent. Null falls back to a clean default. */
  readonly pick = input<WeightPricePick | null>(null);
  readonly size = input<'card' | 'detail'>('card');

  readonly pickChange = output<WeightPricePick>();

  protected readonly quickAmounts = QUICK_AMOUNTS;
  protected readonly caveat = ESTIMATE_CAVEAT;
  /** Unique so the amount label is bound to its own input across many cards. */
  protected readonly inputId = `wp-amount-${nextInputId++}`;

  protected readonly current = computed<WeightPricePick>(
    () => this.pick() ?? defaultPick(this.product()),
  );

  protected readonly tiles = computed(() => activeWeightOptions(this.product()));

  /** Weight mode only makes sense when the API offers packs for this product. */
  protected readonly weightModeAvailable = computed(() => this.tiles().length > 0);

  protected readonly errorText = computed(() => pickError(this.product(), this.current()));

  protected readonly result = computed<{ label: string; value: string } | null>(() => {
    if (this.errorText()) return null;
    const outcome = pickResult(this.product(), this.current());
    if (!outcome) return null;
    // In a card (~94px wide) the full "الوزن التقريبي" label wraps to a second
    // line, which would make price mode taller than weight mode and jump the
    // card on a mode switch — so the card shows the short label.
    return this.size() === 'card' && outcome.label === 'الوزن التقريبي'
      ? { label: 'الوزن', value: outcome.value }
      : outcome;
  });

  protected tileLabel(weightKg: number): string {
    // The card tiles must stay on one line, so they use the compact pack names;
    // the detail screen has the column width for the full Arabic ones.
    return this.size() === 'card' ? formatCompactPackLabel(weightKg) : presetLabel(weightKg);
  }

  protected quickLabel(amount: number): string {
    return formatAmount(amount);
  }

  protected setMode(next: WeightMode): void {
    this.pickChange.emit(switchPickMode(this.product(), this.current(), next));
  }

  protected selectPreset(weightKg: number): void {
    this.pickChange.emit({ ...this.current(), presetWeightKg: weightKg });
  }

  protected onAmountInput(event: Event): void {
    const value = normalizeAmountText((event.target as HTMLInputElement).value);
    this.pickChange.emit({ ...this.current(), amountText: value });
  }

  protected applyQuick(amount: number): void {
    this.pickChange.emit({ ...this.current(), amountText: String(amount) });
  }
}
