import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Check, LucideAngularModule, Zap } from 'lucide-angular';
import {
  ApiError,
  OrderDto,
  OrdersService,
  OrderStatus,
  apiErrorDetail,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import {
  OrderStatusStep,
  formatActorLabel,
  formatAmount,
  formatEgp,
  formatPaymentMethodLabel,
  isEgyptianMobile,
  timelineClass,
  timelineSteps,
} from '@shared/utils';

/** One timeline row: the shared step copy plus the class `timelineClass` chose. */
interface TimelineEntry {
  readonly step: OrderStatusStep;
  readonly cls: 'done' | 'now' | 'dim';
}

/**
 * Order tracking (`/track`).
 *
 * Tracking is phone-bound by design: an order number alone never opens an
 * order, so the screen always asks for the number **and** the phone used to
 * order. Every amount and status comes from the API — nothing here calculates
 * a total or invents a status.
 */
@Component({
  selector: 'mp-track-page',
  imports: [LucideAngularModule],
  providers: [provideIcons({ Zap, Check })],
  templateUrl: './track-page.html',
  styleUrl: './track-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrackPage {
  /**
   * When embedded (inside "طلباتي") the page suppresses its own title block —
   * the host page supplies the heading — and renders just the form + result.
   */
  readonly embedded = input(false);

  private readonly orders = inject(OrdersService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly orderInput = signal('');
  protected readonly phoneInput = signal('');

  protected readonly order = signal<OrderDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly cancelling = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly confirmText = signal<string | null>(null);

  /** The phone that produced the shown order — reused when cancelling it. */
  private readonly trackedPhone = signal('');

  /** Any request in flight — disables the lookup and cancel buttons. */
  protected readonly busy = computed(() => this.loading() || this.cancelling());

  protected readonly orderNumber = computed(() => this.order()?.orderNumber ?? '');

  protected readonly itemsSummary = computed(() => {
    const order = this.order();
    if (!order) return '';
    return order.items
      .map((item) => `${item.productName} × ${formatAmount(item.quantity)}`)
      .join('، ');
  });

  /** The API's total: the fixed final when present, else the running estimate. */
  protected readonly totalText = computed(() => {
    const order = this.order();
    if (!order) return '';
    return formatEgp(order.finalTotal ?? order.currentTotal);
  });

  /** The order's payment method, labelled from the shared helper (no hardcoded copy). */
  protected readonly paymentMethodLabel = computed(() => {
    const order = this.order();
    return order ? formatPaymentMethodLabel(order.paymentMethod) : '';
  });

  /** Who cancelled the order, labelled in Arabic; empty while it is not cancelled. */
  protected readonly cancelledByLabel = computed(() => formatActorLabel(this.order()?.cancelledBy));

  /** `finalTotal === null` means a weighed line's price is not yet fixed. */
  protected readonly isEstimate = computed(() => this.order()?.finalTotal === null);

  protected readonly deliveryLine = computed(() => {
    const order = this.order();
    if (!order) return '';
    const zone = order.address?.zoneName?.trim() ?? '';
    const details = order.address?.details?.trim() ?? '';
    return zone && details ? `${zone} — ${details}` : zone || details;
  });

  protected readonly timeline = computed<readonly TimelineEntry[]>(() => {
    const order = this.order();
    if (!order) return [];
    const steps = timelineSteps(order.deliveryType, order.status);
    const found = steps.findIndex((step) => step.status === order.status);
    const currentIndex = found < 0 ? 0 : found;
    return steps.map((step, index) => ({
      step,
      cls: timelineClass(index, currentIndex, order.status),
    }));
  });

  /** Only an order still awaiting confirmation can be cancelled by the customer. */
  protected readonly canCancel = computed(
    () => this.order()?.status === OrderStatus.PendingConfirmation,
  );

  constructor() {
    const initial = this.route.snapshot.queryParamMap;
    this.orderInput.set(initial.get('order') ?? '');
    this.phoneInput.set(initial.get('phone') ?? '');

    // The success screen and the order history link here with `?order=…&phone=…`.
    // Keep the fields in sync and look the order up whenever both are present.
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const orderParam = params.get('order') ?? '';
        const phoneParam = params.get('phone') ?? '';
        this.orderInput.set(orderParam);
        this.phoneInput.set(phoneParam);
        if (orderParam.trim() && phoneParam.trim()) {
          this.submitLookup(orderParam, phoneParam);
        }
      });
  }

  protected onOrderInput(event: Event): void {
    this.orderInput.set((event.target as HTMLInputElement).value);
    this.errorText.set(null);
  }

  protected onPhoneInput(event: Event): void {
    this.phoneInput.set((event.target as HTMLInputElement).value);
    this.errorText.set(null);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submitLookup(this.orderInput(), this.phoneInput());
  }

  protected onCancel(): void {
    const order = this.order();
    if (!order || !this.canCancel() || this.busy()) return;

    this.cancelling.set(true);
    this.errorText.set(null);
    this.confirmText.set(null);
    this.orders
      .cancel(order.orderNumber, this.trackedPhone() || order.customerPhone)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.order.set(updated);
          this.cancelling.set(false);
          this.confirmText.set('طلبك اتلغى خلاص.');
        },
        error: (error: unknown) => {
          this.cancelling.set(false);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /**
   * Checks the pair the way the screen promises — both fields, an Egyptian
   * mobile — then asks the API. An order number on its own is never sent.
   */
  private submitLookup(rawOrderNumber: string, rawPhone: string): void {
    const orderNumber = rawOrderNumber.trim().toUpperCase();
    const phone = rawPhone.replace(/\s/g, '');

    if (!orderNumber || !phone) {
      this.clearResult();
      this.errorText.set('لازم تدخّل رقم الطلب ورقم التليفون مع بعض.');
      return;
    }
    if (!isEgyptianMobile(phone)) {
      this.clearResult();
      this.errorText.set(
        'رقم التليفون مش مظبوط. اكتب رقم موبايل مصري صحيح بيبدأ بـ 01، زي 01001234567.',
      );
      return;
    }
    this.lookup(orderNumber, phone);
  }

  private lookup(orderNumber: string, phone: string): void {
    this.loading.set(true);
    this.errorText.set(null);
    this.confirmText.set(null);
    this.orders
      .track(orderNumber, phone)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (order) => {
          this.order.set(order);
          this.trackedPhone.set(phone);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.clearResult();
          this.errorText.set(this.describe(error));
        },
      });
  }

  /** Drops any shown order so a failed lookup never leaves a stale result. */
  private clearResult(): void {
    this.order.set(null);
    this.trackedPhone.set('');
    this.confirmText.set(null);
    this.loading.set(false);
  }

  /** The API's own Arabic explanation, else plain-Arabic guidance with a next step. */
  private describe(error: unknown): string {
    const apiError = error as ApiError;
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
