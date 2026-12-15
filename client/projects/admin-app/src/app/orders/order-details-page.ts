import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ArrowRight,
  Ban,
  Check,
  CircleCheck,
  LoaderCircle,
  LucideAngularModule,
  MapPin,
  Pencil,
  RefreshCw,
  Scale,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-angular';
import { Observable, catchError, map, of } from 'rxjs';
import {
  AdminOrderOutcome,
  AdminOrdersService,
  DeliveryRecordDto,
  OrderDto,
  OrderItemDto,
  OrderStatus,
  PaymentStatus,
  PricingType,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount, formatDateTime, formatEgp } from '@shared/utils';
import {
  ADMIN_PAYMENT_LABEL,
  ADMIN_STATUS_CLASS,
  ADMIN_STATUS_LABEL,
  deliveryTypeLabel,
} from './admin-order-status';

/** A status move offered by the `تغيير الحالة` action (§6.4). */
interface StatusAction {
  readonly status: OrderStatus;
  readonly label: string;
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

const TOAST_MS = 5000;

/**
 * Order details (`/orders/:orderNumber`) — `GET /api/v1/admin/orders/{n}`
 * (§6.2), plus the §6.3–§6.8 actions.
 *
 * The API is the only authority here: every action's success/error copy is the
 * server's own `message`, every total and price comes from the returned
 * `OrderDto`, and the client never computes money. Buttons for transitions the
 * API would reject out of hand (confirm on a non-pending order, editing items
 * on a closed order) are hidden; anything subtler is left to the API, whose
 * error is shown verbatim. Courier/delivery actions (§6.9–§6.12) belong to the
 * delivery step; only the read-only delivery record (§6.13) is shown.
 */
@Component({
  selector: 'mp-order-details-page',
  imports: [RouterLink, LucideAngularModule],
  providers: [
    provideIcons({
      ArrowRight,
      Ban,
      Check,
      CircleCheck,
      LoaderCircle,
      MapPin,
      Pencil,
      RefreshCw,
      Scale,
      Trash2,
      TriangleAlert,
      X,
    }),
  ],
  templateUrl: './order-details-page.html',
  styleUrl: './order-details-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderDetailsPage {
  private readonly adminOrders = inject(AdminOrdersService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** Exposed for the template's lookups. */
  protected readonly statusLabel = ADMIN_STATUS_LABEL;
  protected readonly statusClass = ADMIN_STATUS_CLASS;
  protected readonly paymentLabel = ADMIN_PAYMENT_LABEL;
  protected readonly deliveryTypeLabel = deliveryTypeLabel;

  /** Exposed so the template only formats values the API returned. */
  protected readonly formatEgp = formatEgp;
  protected readonly formatAmount = formatAmount;
  protected readonly formatDateTime = formatDateTime;

  protected readonly loading = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly order = signal<OrderDto | null>(null);
  protected readonly delivery = signal<DeliveryRecordDto | null>(null);
  protected readonly busy = signal(false);
  protected readonly toast = signal<Toast | null>(null);

  /** Quantity editor (§6.5): the item being edited and the drafted value. */
  protected readonly editingItemId = signal<number | null>(null);
  protected readonly qtyDraft = signal('');
  /** Weight editor (§6.7): the item being weighed and the drafted value. */
  protected readonly weighingItemId = signal<number | null>(null);
  protected readonly weightDraft = signal('');
  /** Cancel form (§6.8): the mandatory reason. */
  protected readonly cancelReason = signal('');
  protected readonly canceling = signal(false);
  protected readonly confirmState = signal<ConfirmState | null>(null);

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly canConfirm = computed(
    () => this.order()?.status === OrderStatus.PendingConfirmation,
  );
  protected readonly canCancel = computed(() => {
    const status = this.order()?.status;
    return (
      status === OrderStatus.PendingConfirmation ||
      status === OrderStatus.Scheduled ||
      status === OrderStatus.InProgress
    );
  });
  /** §6.5/§6.6 — the API only accepts item edits while pending or scheduled. */
  protected readonly canEditItems = computed(() => {
    const status = this.order()?.status;
    return status === OrderStatus.PendingConfirmation || status === OrderStatus.Scheduled;
  });
  /** §6.7 — weight can be fixed until the order is completed or cancelled. */
  protected readonly canFixWeight = computed(() => {
    const status = this.order()?.status;
    return status !== OrderStatus.Completed && status !== OrderStatus.Cancelled;
  });

  /** The legal §6.4 moves for the current status (confirm handles pending). */
  protected readonly statusActions = computed<readonly StatusAction[]>(() => {
    switch (this.order()?.status) {
      case OrderStatus.Scheduled:
        return [{ status: OrderStatus.InProgress, label: 'بدء التنفيذ' }];
      case OrderStatus.InProgress:
        return [{ status: OrderStatus.Completed, label: 'إتمام الطلب' }];
      default:
        return [];
    }
  });

  protected readonly isPaid = computed(() => this.order()?.paymentStatus === PaymentStatus.Paid);

  constructor() {
    this.route.paramMap
      .pipe(
        map((params) => params.get('orderNumber')),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((orderNumber) => {
        if (!orderNumber) {
          void this.router.navigateByUrl('/orders');
          return;
        }
        this.load(orderNumber);
      });

    this.destroyRef.onDestroy(() => clearTimeout(this.toastTimer));
  }

  protected retry(): void {
    const order = this.order();
    const orderNumber = order?.orderNumber ?? this.route.snapshot.paramMap.get('orderNumber');
    if (orderNumber) this.load(orderNumber);
  }

  /** A weighed item (a product sold by weight, §6.7). */
  protected isWeighed(item: OrderItemDto): boolean {
    return item.pricingType === PricingType.Weighed || item.requestedWeightKg !== null;
  }

  // --- actions -------------------------------------------------------------

  protected confirmOrder(): void {
    const order = this.order();
    if (!order || this.busy()) return;
    this.run(() => this.adminOrders.confirm(order.orderNumber));
  }

  protected changeStatus(action: StatusAction): void {
    const order = this.order();
    if (!order || this.busy()) return;
    this.run(() => this.adminOrders.transitionStatus(order.orderNumber, action.status));
  }

  protected startQuantityEdit(item: OrderItemDto): void {
    this.weighingItemId.set(null);
    this.editingItemId.set(item.id);
    this.qtyDraft.set(String(item.quantity));
  }

  protected onQtyInput(event: Event): void {
    this.qtyDraft.set((event.target as HTMLInputElement).value);
  }

  protected saveQuantity(item: OrderItemDto): void {
    const order = this.order();
    if (!order || this.busy()) return;
    const quantity = Number.parseInt(this.qtyDraft(), 10);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      this.showToast('err', 'الكمية لازم تكون رقم صحيح أكبر من صفر.');
      return;
    }
    this.run(() => this.adminOrders.updateItemQuantity(order.orderNumber, item.id, quantity));
  }

  protected startWeightEdit(item: OrderItemDto): void {
    this.editingItemId.set(null);
    this.weighingItemId.set(item.id);
    this.weightDraft.set(item.actualWeightKg !== null ? String(item.actualWeightKg) : '');
  }

  protected onWeightInput(event: Event): void {
    this.weightDraft.set((event.target as HTMLInputElement).value);
  }

  protected saveWeight(item: OrderItemDto): void {
    const order = this.order();
    if (!order || this.busy()) return;
    const actualWeightKg = Number.parseFloat(this.weightDraft());
    if (!Number.isFinite(actualWeightKg) || actualWeightKg <= 0) {
      this.showToast('err', 'الوزن الفعلي لازم يكون رقم أكبر من صفر.');
      return;
    }
    this.run(() => this.adminOrders.fixWeight(order.orderNumber, item.id, actualWeightKg));
  }

  protected requestDelete(item: OrderItemDto): void {
    this.confirmState.set({
      title: 'حذف صنف',
      body: `هتحذف "${item.productName}" من الطلب. الإجمالي هيتحدّث من السيرفر. متأكد؟`,
      confirmLabel: 'حذف الصنف',
      onConfirm: () => {
        const order = this.order();
        if (order) this.run(() => this.adminOrders.deleteItem(order.orderNumber, item.id));
      },
    });
  }

  protected onReasonInput(event: Event): void {
    this.cancelReason.set((event.target as HTMLTextAreaElement).value);
  }

  protected submitCancel(event: Event): void {
    event.preventDefault();
    const order = this.order();
    if (!order || this.busy() || this.canceling()) return;
    const reason = this.cancelReason().trim();
    if (!reason) {
      this.showToast('err', 'سبب الإلغاء مطلوب.');
      return;
    }
    this.confirmState.set({
      title: 'إلغاء الطلب',
      body: `هيتم إلغاء الطلب ${order.orderNumber} نهائيًا ولن يمكن الرجوع. متأكد؟`,
      confirmLabel: 'تأكيد الإلغاء',
      onConfirm: () => {
        this.canceling.set(true);
        this.run(() => this.adminOrders.cancel(order.orderNumber, reason), () => {
          this.canceling.set(false);
          this.cancelReason.set('');
        });
      },
    });
  }

  protected confirmYes(): void {
    const state = this.confirmState();
    this.confirmState.set(null);
    state?.onConfirm();
  }

  protected confirmNo(): void {
    this.confirmState.set(null);
  }

  /** Dismisses an open quantity/weight editor without saving. */
  protected cancelEdit(): void {
    this.closeEditors();
  }

  /** Brings the cancel form into view from the action bar. */
  protected scrollToCancel(): void {
    globalThis.document?.getElementById('cancel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected dismissToast(): void {
    clearTimeout(this.toastTimer);
    this.toast.set(null);
  }

  // --- internals -----------------------------------------------------------

  private load(orderNumber: string): void {
    this.loading.set(true);
    this.errorText.set(null);
    this.order.set(null);
    this.delivery.set(null);
    this.closeEditors();
    this.adminOrders
      .get(orderNumber)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (order) => {
          this.order.set(order);
          this.loading.set(false);
          this.loadDelivery(order.orderNumber);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /** Read-only delivery info (§6.13); a 404 (no courier yet) is not an error. */
  private loadDelivery(orderNumber: string): void {
    this.adminOrders
      .getDelivery(orderNumber)
      .pipe(
        catchError(() => of(null)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((record) => this.delivery.set(record));
  }

  /**
   * Runs one admin action: replaces the order with the API's returned snapshot,
   * closes editors, and surfaces the API's own `message` as a toast. Money and
   * status always come from the response — never recalculated here.
   */
  private run(factory: () => Observable<AdminOrderOutcome>, after?: () => void): void {
    this.busy.set(true);
    factory()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.busy.set(false);
          this.order.set(outcome.order);
          this.closeEditors();
          this.showToast('ok', outcome.message);
          after?.();
          this.loadDelivery(outcome.order.orderNumber);
        },
        error: (error: unknown) => {
          this.busy.set(false);
          after?.();
          this.showToast('err', this.describe(error));
        },
      });
  }

  private closeEditors(): void {
    this.editingItemId.set(null);
    this.weighingItemId.set(null);
    this.qtyDraft.set('');
    this.weightDraft.set('');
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
