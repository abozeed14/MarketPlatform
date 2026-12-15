import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { LucideAngularModule, ShoppingBag, X } from 'lucide-angular';
import { PricingType, ProductDto, ProductWeightOptionDto } from '@shared/data-access';
import { formatAmount, formatApproxWeightKg, formatEgp, formatPackLabel, formatPricePerUnit } from '@shared/utils';
import { provideIcons } from '../lucide-icons';

/** The weight the shopper chose in the sheet, ready for the parent to add. */
export interface CustomAmountSelection {
  productId: number;
  weightKg: number;
}

const QUICK_AMOUNTS = [20, 50, 100] as const;
const DEFAULT_MIN_KG = 0.1;
const DEFAULT_MAX_KG = 10;

/** Converts Arabic-Indic digits to Latin and keeps digits plus one decimal dot. */
function normalizeAmount(raw: string): string {
  const latin = raw.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code - (code >= 0x06f0 ? 0x06f0 : 0x0660));
  });
  const cleaned = latin.replace(/[^\d.]/g, '');
  const dot = cleaned.indexOf('.');
  if (dot === -1) return cleaned;
  return `${cleaned.slice(0, dot + 1)}${cleaned.slice(dot + 1).replace(/\./g, '')}`;
}

/**
 * The custom-amount control for a weighed product.
 *
 * A weighed product is sold in preset packs, but the shopper can also name an
 * amount in EGP ("جبنة رومي بـ ٥٠ جنيه"); that amount is converted to an
 * approximate weight with the product's per-kg price and validated against the
 * API's min/max. Presentational only — it emits the chosen weight and lets the
 * parent add it to the cart. Renders nothing while `product` is null.
 */
@Component({
  selector: 'mp-custom-amount-sheet',
  templateUrl: './custom-amount-sheet.html',
  styleUrl: './custom-amount-sheet.scss',
  imports: [LucideAngularModule],
  providers: [provideIcons({ ShoppingBag, X })],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomAmountSheet {
  readonly product = input<ProductDto | null>(null);

  readonly closed = output<void>();
  readonly added = output<CustomAmountSelection>();

  protected readonly quickAmounts = QUICK_AMOUNTS;

  protected readonly amountText = signal('');
  protected readonly presetWeightKg = signal<number | null>(null);

  protected readonly isWeighed = computed(
    () => this.product()?.pricingType === PricingType.Weighed,
  );

  protected readonly activeWeights = computed<ProductWeightOptionDto[]>(() =>
    (this.product()?.weightOptions ?? []).filter((option) => option.isActive),
  );

  /** The price per unit the amount is divided by — the API's discounted price. */
  protected readonly perKg = computed<number | null>(() => {
    const product = this.product();
    if (!product) return null;
    const value = product.discountedPrice ?? product.pricePerUnit;
    return value > 0 ? value : null;
  });

  protected readonly perKgText = computed(() => {
    const perKg = this.perKg();
    return perKg === null ? '' : formatPricePerUnit(perKg, this.product()?.unit);
  });

  protected readonly minKg = computed(() => this.product()?.minWeightKg ?? DEFAULT_MIN_KG);
  protected readonly maxKg = computed(() => this.product()?.maxWeightKg ?? DEFAULT_MAX_KG);

  /** The parsed EGP amount, or null while the field is empty/unusable. */
  private readonly amount = computed<number | null>(() => {
    const text = this.amountText().trim();
    if (!text || text === '.') return null;
    const value = Number(text);
    return Number.isFinite(value) ? value : null;
  });

  /** The weight a preset pack or a custom amount would add, in kg. */
  protected readonly selectedWeightKg = computed<number | null>(() => {
    const preset = this.presetWeightKg();
    if (preset !== null) return preset;
    const amount = this.amount();
    const perKg = this.perKg();
    if (amount === null || amount <= 0 || perKg === null) return null;
    return Math.round((amount / perKg) * 100) / 100;
  });

  protected readonly amountError = computed<string | null>(() => {
    if (this.presetWeightKg() !== null) return null;
    const text = this.amountText().trim();
    if (!text) return null;
    const amount = this.amount();
    if (amount === null) return 'اكتب مبلغ صحيح بالجنيه.';
    if (amount <= 0) return 'المبلغ لازم يكون أكبر من صفر.';
    const perKg = this.perKg();
    if (perKg === null) return 'سعر المنتج ده مش متاح دلوقتي.';
    const weight = this.selectedWeightKg();
    if (weight === null) return 'اكتب مبلغ صحيح بالجنيه.';
    if (weight < this.minKg()) {
      return `المبلغ صغير أوي — أقل وزن ${formatApproxWeightKg(this.minKg())}.`;
    }
    if (weight > this.maxKg()) {
      return `المبلغ كبير — أقصى وزن ${formatApproxWeightKg(this.maxKg())}.`;
    }
    return null;
  });

  /** The custom-mode weight preview, e.g. `≈ ٠٫٢٨ كجم`. Empty for presets. */
  protected readonly previewWeightText = computed(() => {
    if (this.presetWeightKg() !== null || this.amountError() !== null) return '';
    const weight = this.selectedWeightKg();
    return weight === null ? '' : `≈ ${formatApproxWeightKg(weight)}`;
  });

  /** The estimated total for the current choice — the API value for a preset. */
  protected readonly previewTotalText = computed(() => {
    const preset = this.presetWeightKg();
    if (preset !== null) {
      const option = this.activeWeights().find((candidate) => candidate.weightKg === preset);
      return option ? formatEgp(option.estimatedPrice) : '';
    }
    const amount = this.amount();
    return amount !== null && amount > 0 && this.amountError() === null
      ? formatEgp(amount)
      : '';
  });

  protected readonly canSubmit = computed(() => {
    if (!this.product() || !this.isWeighed()) return false;
    if (this.presetWeightKg() !== null) return true;
    return this.selectedWeightKg() !== null && this.amountError() === null;
  });

  constructor() {
    // A fresh product starts from a clean sheet (no preset, no amount typed).
    effect(() => {
      this.product();
      this.amountText.set('');
      this.presetWeightKg.set(null);
    });
  }

  protected weightLabel(weightKg: number): string {
    return formatPackLabel(weightKg);
  }

  protected quickLabel(amount: number): string {
    return formatAmount(amount);
  }

  protected estimatedPriceText(option: ProductWeightOptionDto): string {
    return formatEgp(option.estimatedPrice);
  }

  protected onAmountInput(event: Event): void {
    this.presetWeightKg.set(null);
    this.amountText.set(normalizeAmount((event.target as HTMLInputElement).value));
  }

  protected applyQuick(amount: number): void {
    this.presetWeightKg.set(null);
    this.amountText.set(String(amount));
  }

  protected selectPreset(weightKg: number): void {
    this.presetWeightKg.set(weightKg);
    this.amountText.set('');
  }

  protected onAdd(): void {
    const product = this.product();
    const weight = this.selectedWeightKg();
    if (!product || weight === null || !this.canSubmit()) return;
    this.added.emit({ productId: product.id, weightKg: weight });
  }

  protected onDismiss(): void {
    this.closed.emit();
  }
}
