import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CircleCheck, LoaderCircle, LucideAngularModule, RefreshCw, Store, TriangleAlert, X } from 'lucide-angular';
import {
  AdminDeliveryService,
  UpdateStoreSettingsRequest,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount, formatEgp } from '@shared/utils';

const TOAST_MS = 5000;

interface Toast {
  readonly kind: 'ok' | 'err';
  readonly text: string;
}

/**
 * Store settings (`/settings`) — `GET` §7.17 and `PUT` §7.18.
 *
 * The one setting here is free delivery: a toggle plus a threshold in EGP. When
 * it is on, the customer's checkout fee becomes 0 once the cart total reaches
 * the threshold. The API is the only authority — it validates the threshold
 * (≥ 0) and rounds it to the money scale, and the response is re-read into the
 * form. `GET` never 404s: with no row it returns the defaults (off, 500).
 */
@Component({
  selector: 'mp-settings-page',
  imports: [LucideAngularModule],
  providers: [provideIcons({ CircleCheck, LoaderCircle, RefreshCw, Store, TriangleAlert, X })],
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {
  private readonly delivery = inject(AdminDeliveryService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly formatEgp = formatEgp;
  protected readonly formatAmount = formatAmount;

  protected readonly loading = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly loaded = signal(false);
  protected readonly enabled = signal(false);
  protected readonly threshold = signal('');
  protected readonly busy = signal(false);
  protected readonly toast = signal<Toast | null>(null);

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  /** The threshold as a number, so the summary panel can format it with `formatEgp`. */
  protected readonly thresholdNumber = computed(() => Number.parseFloat(this.threshold()));

  constructor() {
    this.load();
    this.destroyRef.onDestroy(() => clearTimeout(this.toastTimer));
  }

  protected reload(): void {
    this.load();
  }

  protected toggleEnabled(): void {
    this.enabled.update((value) => !value);
  }

  protected onThresholdInput(event: Event): void {
    this.threshold.set((event.target as HTMLInputElement).value);
  }

  protected save(event: Event): void {
    event.preventDefault();
    if (this.busy() || !this.loaded()) return;

    const threshold = Number.parseFloat(this.threshold());
    if (!Number.isFinite(threshold) || threshold < 0) {
      this.showToast('err', 'حد التوصيل المجاني لازم يكون رقم أكبر من أو يساوي صفر.');
      return;
    }
    if (this.enabled() && threshold <= 0) {
      this.showToast('err', 'لو التوصيل المجاني مفعّل، الحد لازم يكون أكبر من صفر.');
      return;
    }

    const request: UpdateStoreSettingsRequest = {
      freeDeliveryEnabled: this.enabled(),
      freeDeliveryThreshold: threshold,
    };
    this.busy.set(true);
    this.delivery
      .updateSettings(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.busy.set(false);
          this.apply(outcome.settings);
          this.showToast('ok', outcome.message);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.showToast('err', this.describe(error));
        },
      });
  }

  protected dismissToast(): void {
    clearTimeout(this.toastTimer);
    this.toast.set(null);
  }

  // --- internals -----------------------------------------------------------

  private load(): void {
    this.loading.set(true);
    this.errorText.set(null);
    this.delivery
      .getSettings()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (settings) => {
          this.apply(settings);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.errorText.set(this.describe(error));
        },
      });
  }

  private apply(settings: { freeDeliveryEnabled: boolean; freeDeliveryThreshold: number }): void {
    this.enabled.set(settings.freeDeliveryEnabled);
    this.threshold.set(String(settings.freeDeliveryThreshold));
    this.loaded.set(true);
  }

  private showToast(kind: Toast['kind'], text: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ kind, text });
    this.toastTimer = setTimeout(() => this.toast.set(null), TOAST_MS);
  }

  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
