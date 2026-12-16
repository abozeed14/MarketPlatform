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
  Bike,
  CircleCheck,
  LucideAngularModule,
  Pencil,
  Phone,
  Plus,
  Power,
  RefreshCw,
  TriangleAlert,
  X,
} from 'lucide-angular';
import { Observable } from 'rxjs';
import {
  AdminDeliveryService,
  CreateCourierRequest,
  CourierDto,
  UpdateCourierRequest,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount } from '@shared/utils';

/** Couriers are few; one page holds them all (contract max page size). */
const COURIER_PAGE_SIZE = 100;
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

/** The create/edit dialog's draft. */
interface CourierEditor {
  readonly mode: 'create' | 'edit';
  readonly id: number | null;
  readonly name: string;
  readonly phone: string;
  readonly notes: string;
}

/**
 * Couriers (`/delivery/couriers`) — `GET` §7.12 plus create §7.13, edit §7.14
 * and activate/deactivate §7.15.
 *
 * The API validates and stores the phone as a normalized Egyptian mobile; this
 * page only sends what staff typed and renders what comes back. When a courier
 * is deactivated the API refuses to assign them to an order — the assign
 * picker on the order details screen lists active couriers only, so a
 * deactivated courier is never offered there.
 */
@Component({
  selector: 'mp-couriers-page',
  imports: [LucideAngularModule],
  providers: [
    provideIcons({ Bike, CircleCheck, Pencil, Phone, Plus, Power, RefreshCw, TriangleAlert, X }),
  ],
  templateUrl: './couriers-page.html',
  styleUrl: './couriers-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CouriersPage {
  private readonly delivery = inject(AdminDeliveryService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly formatAmount = formatAmount;

  protected readonly loading = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly couriers = signal<readonly CourierDto[]>([]);
  protected readonly totalCount = signal(0);
  protected readonly busy = signal(false);
  protected readonly toast = signal<Toast | null>(null);
  protected readonly editor = signal<CourierEditor | null>(null);
  protected readonly confirmState = signal<ConfirmState | null>(null);

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly activeCount = computed(
    () => this.couriers().filter((courier) => courier.isActive).length,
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
    this.editor.set({ mode: 'create', id: null, name: '', phone: '', notes: '' });
  }

  protected openEdit(courier: CourierDto): void {
    this.editor.set({
      mode: 'edit',
      id: courier.id,
      name: courier.name,
      phone: courier.phone,
      notes: courier.notes ?? '',
    });
  }

  protected closeEditor(): void {
    this.editor.set(null);
  }

  protected onNameInput(event: Event): void {
    this.patchEditor({ name: (event.target as HTMLInputElement).value });
  }

  protected onPhoneInput(event: Event): void {
    this.patchEditor({ phone: (event.target as HTMLInputElement).value });
  }

  protected onNotesInput(event: Event): void {
    this.patchEditor({ notes: (event.target as HTMLTextAreaElement).value });
  }

  protected saveEditor(event: Event): void {
    event.preventDefault();
    const draft = this.editor();
    if (!draft || this.busy()) return;

    const name = draft.name.trim();
    if (!name) {
      this.showToast('err', 'اسم المندوب مطلوب.');
      return;
    }
    const phone = draft.phone.trim();
    if (!phone) {
      this.showToast('err', 'رقم تليفون المندوب مطلوب.');
      return;
    }
    const notes = draft.notes.trim();

    if (draft.mode === 'create') {
      const request: CreateCourierRequest = { name, phone, notes: notes || null };
      this.run(() => this.delivery.createCourier(request));
      return;
    }

    const id = draft.id;
    if (id === null) return;
    const request: UpdateCourierRequest = { name, phone, notes: notes || null };
    this.run(() => this.delivery.updateCourier(id, request));
  }

  // --- activate / deactivate ----------------------------------------------

  protected requestToggleActive(courier: CourierDto): void {
    if (this.busy()) return;
    if (courier.isActive) {
      this.confirmState.set({
        title: 'إيقاف المندوب',
        body:
          `هتوقف المندوب "${courier.name}". مش هيتقدر يتعيّن لطلبات جديدة لحد ما ترجّعه. ` +
          `الطلبات المعيّن عليها بالفعل مش هتتأثر. متأكد؟`,
        confirmLabel: 'إيقاف المندوب',
        onConfirm: () => this.setActive(courier, false),
      });
      return;
    }
    this.confirmState.set({
      title: 'تشغيل المندوب',
      body: `هرجّع المندوب "${courier.name}" متاح للتعيين على الطلبات. متأكد؟`,
      confirmLabel: 'تشغيل المندوب',
      onConfirm: () => this.setActive(courier, true),
    });
  }

  private setActive(courier: CourierDto, isActive: boolean): void {
    this.run(() => this.delivery.setCourierActive(courier.id, isActive));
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

  private patchEditor(patch: Partial<CourierEditor>): void {
    this.editor.update((draft) => (draft ? { ...draft, ...patch } : draft));
  }

  private load(): void {
    this.loading.set(true);
    this.errorText.set(null);
    this.delivery
      .listCouriers({ page: 1, pageSize: COURIER_PAGE_SIZE })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.couriers.set(data?.items ?? []);
          this.totalCount.set(data?.totalCount ?? 0);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.couriers.set([]);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /**
   * Runs one write: on success it closes the dialog, re-reads the list from the
   * API and toasts the API's own `message`; on failure it toasts the error.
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
