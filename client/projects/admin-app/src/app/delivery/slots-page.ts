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
  CalendarClock,
  CircleCheck,
  Clock,
  LucideAngularModule,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-angular';
import { Observable } from 'rxjs';
import {
  AdminDeliveryService,
  CreateDeliverySlotTemplateRequest,
  DeliverySlotTemplateDto,
  SlotInstanceDto,
  UpdateDeliverySlotTemplateRequest,
  ZoneDto,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount, formatDate } from '@shared/utils';

/** Templates are few; one page holds them all (contract max page size). */
const PAGE_SIZE = 100;
const TOAST_MS = 5000;
/** §7.7 — the server default for `MaxOrdersPerSlot`. */
const DEFAULT_CAPACITY = 10;

/**
 * Cairo calendar day as `YYYY-MM-DD`. Slot dates are plain dates (DateOnly), so
 * they are resolved on the Egypt calendar — the same way the customer app does.
 */
const cairoDayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function cairoDate(offsetDays: number): string {
  return cairoDayFormatter.format(new Date(Date.now() + offsetDays * 86_400_000));
}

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

/** The template create/edit dialog's draft (times as an input's `HH:mm`). */
interface TemplateEditor {
  readonly mode: 'create' | 'edit';
  readonly id: number | null;
  readonly zoneId: string;
  readonly label: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly capacity: string;
}

/**
 * Delivery slots (`/delivery/slots`) — slot templates (§7.6–§7.9) and the
 * day's slot instances (§7.10–§7.11).
 *
 * **Time trap:** `StartTime`/`EndTime` are Cairo wall-clock `TimeOnly` values
 * (the 12:00–20:00 window), never UTC instants — so they are shown exactly as
 * the API sent them (`HH:mm`), with no timezone conversion. The date the
 * instances belong to *is* resolved on the Egypt calendar (today / tomorrow
 * only, §7.10).
 *
 * Generating instances (§7.11) is idempotent: it creates one row per active
 * template for the chosen day and skips the ones that already exist; the API's
 * own `message` is toasted and the list is re-read.
 */
@Component({
  selector: 'mp-slots-page',
  imports: [LucideAngularModule],
  providers: [
    provideIcons({
      CalendarClock,
      CircleCheck,
      Clock,
      Pencil,
      Plus,
      Power,
      RefreshCw,
      Sparkles,
      TriangleAlert,
      X,
    }),
  ],
  templateUrl: './slots-page.html',
  styleUrl: './slots-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SlotsPage {
  private readonly delivery = inject(AdminDeliveryService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly formatAmount = formatAmount;
  protected readonly formatDate = formatDate;

  protected readonly loadingTemplates = signal(false);
  protected readonly errorTemplates = signal<string | null>(null);
  protected readonly templates = signal<readonly DeliverySlotTemplateDto[]>([]);
  protected readonly zones = signal<readonly ZoneDto[]>([]);

  protected readonly loadingInstances = signal(false);
  protected readonly errorInstances = signal<string | null>(null);
  protected readonly instances = signal<readonly SlotInstanceDto[]>([]);
  /** 0 = today, 1 = tomorrow (Cairo). */
  protected readonly dayOffset = signal(0);

  protected readonly busy = signal(false);
  protected readonly generating = signal(false);
  protected readonly toast = signal<Toast | null>(null);
  protected readonly editor = signal<TemplateEditor | null>(null);
  protected readonly confirmState = signal<ConfirmState | null>(null);

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  /** The Cairo date the instance list belongs to. */
  protected readonly instanceDate = computed(() => cairoDate(this.dayOffset()));
  protected readonly activeTemplateCount = computed(
    () => this.templates().filter((template) => template.isActive).length,
  );

  constructor() {
    this.loadTemplates();
    this.loadZones();
    this.loadInstances();
    this.destroyRef.onDestroy(() => clearTimeout(this.toastTimer));
  }

  protected reloadTemplates(): void {
    this.loadTemplates();
  }

  protected reloadInstances(): void {
    this.loadInstances();
  }

  /** `HH:mm:ss` from the API → `HH:mm` for display (no timezone conversion). */
  protected hhmm(value: string): string {
    return value.slice(0, 5);
  }

  protected zoneLabel(zoneId: number | null): string {
    if (zoneId === null) return 'كل المناطق';
    const zone = this.zones().find((candidate) => candidate.id === zoneId);
    return zone ? zone.name : `منطقة #${zoneId}`;
  }

  // --- day + generate ------------------------------------------------------

  protected setDay(offset: number): void {
    if (this.dayOffset() === offset) return;
    this.dayOffset.set(offset);
    this.loadInstances();
  }

  protected generate(): void {
    if (this.generating()) return;
    const date = this.instanceDate();
    this.generating.set(true);
    this.delivery
      .generateSlotInstances(date)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.generating.set(false);
          this.showToast(
            'ok',
            outcome.message || `تم إنشاء ${formatAmount(outcome.result.createdCount)} موعد للتوصيل.`,
          );
          this.loadInstances();
        },
        error: (error: unknown) => {
          this.generating.set(false);
          this.showToast('err', this.describe(error));
        },
      });
  }

  // --- template editor -----------------------------------------------------

  protected openCreate(): void {
    this.editor.set({
      mode: 'create',
      id: null,
      zoneId: '',
      label: '',
      startTime: '12:00',
      endTime: '14:00',
      capacity: String(DEFAULT_CAPACITY),
    });
  }

  protected openEdit(template: DeliverySlotTemplateDto): void {
    this.editor.set({
      mode: 'edit',
      id: template.id,
      zoneId: template.zoneId === null ? '' : String(template.zoneId),
      label: template.label,
      startTime: this.hhmm(template.startTime),
      endTime: this.hhmm(template.endTime),
      capacity: String(template.maxOrdersPerSlot),
    });
  }

  protected closeEditor(): void {
    this.editor.set(null);
  }

  protected onLabelInput(event: Event): void {
    this.patchEditor({ label: (event.target as HTMLInputElement).value });
  }

  protected onStartInput(event: Event): void {
    this.patchEditor({ startTime: (event.target as HTMLInputElement).value });
  }

  protected onEndInput(event: Event): void {
    this.patchEditor({ endTime: (event.target as HTMLInputElement).value });
  }

  protected onCapacityInput(event: Event): void {
    this.patchEditor({ capacity: (event.target as HTMLInputElement).value });
  }

  protected onZoneInput(event: Event): void {
    this.patchEditor({ zoneId: (event.target as HTMLSelectElement).value });
  }

  protected saveEditor(event: Event): void {
    event.preventDefault();
    const draft = this.editor();
    if (!draft || this.busy()) return;

    const label = draft.label.trim();
    if (!label) {
      this.showToast('err', 'اسم الموعد مطلوب.');
      return;
    }
    if (!draft.startTime || !draft.endTime) {
      this.showToast('err', 'وقت البداية والنهاية مطلوبين.');
      return;
    }
    const capacity = Number.parseInt(draft.capacity, 10);
    if (!Number.isInteger(capacity) || capacity < 1) {
      this.showToast('err', 'أقصى عدد طلبات للموعد لازم يكون رقم صحيح أكبر من صفر.');
      return;
    }
    const zoneId = draft.zoneId === '' ? null : Number.parseInt(draft.zoneId, 10);

    if (draft.mode === 'create') {
      const request: CreateDeliverySlotTemplateRequest = {
        zoneId,
        label,
        startTime: draft.startTime,
        endTime: draft.endTime,
        maxOrdersPerSlot: capacity,
      };
      this.run(() => this.delivery.createSlotTemplate(request));
      return;
    }

    const id = draft.id;
    if (id === null) return;
    const request: UpdateDeliverySlotTemplateRequest = {
      zoneId,
      label,
      startTime: draft.startTime,
      endTime: draft.endTime,
      maxOrdersPerSlot: capacity,
    };
    this.run(() => this.delivery.updateSlotTemplate(id, request));
  }

  // --- activate / deactivate ----------------------------------------------

  protected requestToggleActive(template: DeliverySlotTemplateDto): void {
    if (this.busy()) return;
    if (template.isActive) {
      this.confirmState.set({
        title: 'إيقاف الموعد',
        body:
          `هتوقف موعد "${template.label}". الموعد مش هيتولّد للعملاء ولا يظهر في صفحة ` +
          `الدفع لحد ما ترجّعه. متأكد؟`,
        confirmLabel: 'إيقاف الموعد',
        onConfirm: () => this.setActive(template, false),
      });
      return;
    }
    this.confirmState.set({
      title: 'تشغيل الموعد',
      body:
        `هرجّع موعد "${template.label}" نشط. التشغيل بيعيد التحقق من الموعد، ولو بيتداخل ` +
        `مع موعد نشط تاني هيرفضه السيرفر. متأكد؟`,
      confirmLabel: 'تشغيل الموعد',
      onConfirm: () => this.setActive(template, true),
    });
  }

  private setActive(template: DeliverySlotTemplateDto, isActive: boolean): void {
    this.run(() => this.delivery.setSlotTemplateActive(template.id, isActive));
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

  private patchEditor(patch: Partial<TemplateEditor>): void {
    this.editor.update((draft) => (draft ? { ...draft, ...patch } : draft));
  }

  private loadTemplates(): void {
    this.loadingTemplates.set(true);
    this.errorTemplates.set(null);
    this.delivery
      .listSlotTemplates({ page: 1, pageSize: PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.templates.set(data?.items ?? []);
          this.loadingTemplates.set(false);
        },
        error: (error: unknown) => {
          this.loadingTemplates.set(false);
          this.templates.set([]);
          this.errorTemplates.set(this.describe(error));
        },
      });
  }

  private loadZones(): void {
    this.delivery
      .listZones({ page: 1, pageSize: PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.zones.set(data?.items ?? []),
        error: () => this.zones.set([]),
      });
  }

  private loadInstances(): void {
    this.loadingInstances.set(true);
    this.errorInstances.set(null);
    this.delivery
      .listSlotInstances(this.instanceDate(), { page: 1, pageSize: PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.instances.set(data?.items ?? []);
          this.loadingInstances.set(false);
        },
        error: (error: unknown) => {
          this.loadingInstances.set(false);
          this.instances.set([]);
          this.errorInstances.set(this.describe(error));
        },
      });
  }

  /**
   * Runs one write: on success it closes the dialog, re-reads the templates
   * from the API and toasts the API's own `message`; on failure it toasts the
   * error.
   */
  private run(factory: () => Observable<{ message: string }>): void {
    this.busy.set(true);
    factory()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.busy.set(false);
          this.editor.set(null);
          this.showToast('ok', outcome.message);
          this.loadTemplates();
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
