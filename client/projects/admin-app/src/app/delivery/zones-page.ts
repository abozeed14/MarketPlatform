import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  CircleCheck,
  LucideAngularModule,
  MapPin,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  TriangleAlert,
  X,
} from 'lucide-angular';
import { Observable } from 'rxjs';
import {
  AdminDeliveryService,
  CreateZoneRequest,
  UpdateZoneRequest,
  ZoneDto,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount, formatEgp } from '@shared/utils';

/** Zones are few; one page holds them all (contract max page size). */
const ZONE_PAGE_SIZE = 100;
const TOAST_MS = 5000;

/** One click away from a destructive action, pending an explicit confirm. */
interface ConfirmState {
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
  readonly onConfirm: () => void;
}

interface Toast {
  readonly kind: 'ok' | 'err';
  readonly text: string;
}

/** The create/edit dialog's draft. The fee is a string because it is an input's value. */
interface ZoneEditor {
  readonly mode: 'create' | 'edit';
  readonly id: number | null;
  readonly name: string;
  readonly fee: string;
}

/**
 * Delivery zones (`/delivery/zones`) — `GET` §7.1 plus create §7.3, edit §7.4
 * and activate/deactivate §7.5.
 *
 * The API is the only authority on the fee: it validates and rounds it, and this
 * page only renders the number it returns. Every write's success/error copy is
 * the API's own `message`, and the list is re-read afterwards — nothing is
 * patched locally. Deactivating warns that the zone disappears from the
 * customer's checkout, because an inactive zone is hidden from the customer app
 * (§7.5).
 *
 * New zones need no code change: the customer checkout builds its zone list
 * from the same zones endpoint, so a zone created here shows up there at once.
 */
@Component({
  selector: 'mp-zones-page',
  imports: [LucideAngularModule],
  providers: [
    provideIcons({ CircleCheck, MapPin, Pencil, Plus, Power, RefreshCw, TriangleAlert, X }),
  ],
  templateUrl: './zones-page.html',
  styleUrl: './zones-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ZonesPage {
  private readonly delivery = inject(AdminDeliveryService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly formatEgp = formatEgp;
  protected readonly formatAmount = formatAmount;

  protected readonly loading = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly zones = signal<readonly ZoneDto[]>([]);
  protected readonly totalCount = signal(0);
  protected readonly busy = signal(false);
  protected readonly toast = signal<Toast | null>(null);
  protected readonly editor = signal<ZoneEditor | null>(null);
  protected readonly confirmState = signal<ConfirmState | null>(null);

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly activeCount = computed(
    () => this.zones().filter((zone) => zone.isActive).length,
  );

  constructor() {
    this.load();
    this.destroyRef.onDestroy(() => clearTimeout(this.toastTimer));
  }

  protected reload(): void {
    this.load();
  }

  // --- editor --------------------------------------------------------------

  protected openCreate(): void {
    this.editor.set({ mode: 'create', id: null, name: '', fee: '' });
  }

  protected openEdit(zone: ZoneDto): void {
    this.editor.set({
      mode: 'edit',
      id: zone.id,
      name: zone.name,
      fee: String(zone.deliveryFee),
    });
  }

  protected closeEditor(): void {
    this.editor.set(null);
  }

  protected onNameInput(event: Event): void {
    this.patchEditor({ name: (event.target as HTMLInputElement).value });
  }

  protected onFeeInput(event: Event): void {
    this.patchEditor({ fee: (event.target as HTMLInputElement).value });
  }

  protected saveEditor(event: Event): void {
    event.preventDefault();
    const draft = this.editor();
    if (!draft || this.busy()) return;

    const name = draft.name.trim();
    if (!name) {
      this.showToast('err', 'اسم المنطقة مطلوب.');
      return;
    }
    const fee = Number.parseFloat(draft.fee);
    if (!Number.isFinite(fee) || fee < 0) {
      this.showToast('err', 'رسوم التوصيل لازم تكون رقم أكبر من أو يساوي صفر.');
      return;
    }

    if (draft.mode === 'create') {
      const request: CreateZoneRequest = { name, deliveryFee: fee };
      this.run(() => this.delivery.createZone(request));
      return;
    }

    const id = draft.id;
    if (id === null) return;
    const request: UpdateZoneRequest = { name, deliveryFee: fee };
    this.run(() => this.delivery.updateZone(id, request));
  }

  // --- activate / deactivate ----------------------------------------------

  protected requestToggleActive(zone: ZoneDto): void {
    if (this.busy()) return;
    if (zone.isActive) {
      this.confirmState.set({
        title: 'إيقاف المنطقة',
        body:
          `هتوقف منطقة "${zone.name}". المنطقة دي هتختفي من صفحة الدفع في تطبيق العملاء ` +
          `مش هيتقدر العميل يختارها لحد ما ترجّعها. متأكد؟`,
        confirmLabel: 'إيقاف المنطقة',
        onConfirm: () => this.setActive(zone, false),
      });
      return;
    }
    this.confirmState.set({
      title: 'تشغيل المنطقة',
      body: `هرجّع منطقة "${zone.name}" تظهر تاني في صفحة الدفع في تطبيق العملاء. متأكد؟`,
      confirmLabel: 'تشغيل المنطقة',
      onConfirm: () => this.setActive(zone, true),
    });
  }

  private setActive(zone: ZoneDto, isActive: boolean): void {
    this.run(() => this.delivery.setZoneActive(zone.id, isActive));
  }

  // --- modal / toast -------------------------------------------------------

  protected confirmYes(): void {
    const state = this.confirmState();
    this.confirmState.set(null);
    state?.onConfirm();
  }

  protected confirmNo(): void {
    this.confirmState.set(null);
  }

  protected dismissToast(): void {
    clearTimeout(this.toastTimer);
    this.toast.set(null);
  }

  // --- internals -----------------------------------------------------------

  private patchEditor(patch: Partial<ZoneEditor>): void {
    this.editor.update((draft) => (draft ? { ...draft, ...patch } : draft));
  }

  private load(): void {
    this.loading.set(true);
    this.errorText.set(null);
    this.delivery
      .listZones({ page: 1, pageSize: ZONE_PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.zones.set(data?.items ?? []);
          this.totalCount.set(data?.totalCount ?? 0);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.zones.set([]);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /**
   * Runs one write: on success it closes the dialog, re-reads the list from the
   * API and toasts the API's own `message`; on failure it toasts the error.
   * Every §7 write returns at least the API's `message`.
   */
  private run(factory: () => Observable<{ message: string }>, after?: () => void): void {
    this.busy.set(true);
    factory()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.busy.set(false);
          this.editor.set(null);
          this.showToast('ok', outcome.message);
          after?.();
          this.load();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.showToast('err', this.describe(error));
        },
      });
  }

  private showToast(kind: Toast['kind'], text: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ kind, text });
    this.toastTimer = setTimeout(() => this.toast.set(null), TOAST_MS);
  }

  /** The API's own Arabic explanation, else plain-Arabic guidance. */
  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
