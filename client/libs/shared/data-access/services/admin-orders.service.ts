import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiMethod, ApiService } from '../api/api.service';
import { createApiError } from '../api/api-error';
import {
  AdminOrderQuery,
  AdminUpdateOrderItemRequest,
  AssignCourierRequest,
  CancelOrderRequest,
  CollectPaymentRequest,
  DeliveryFailedRequest,
  DeliveryRecordDto,
  FixOrderWeightRequest,
  OrderDto,
  OrderItemDecisionRequest,
  OrderListItemDto,
  OrderStatus,
  PagedResponse,
  TransitionOrderStatusRequest,
} from '../models';

const ADMIN_ORDERS_BASE = '/api/v1/admin/orders';

/**
 * An action's result: the refreshed order, plus the API's own Arabic `message`
 * for the confirmation toast — never copy invented on the client.
 */
export interface AdminOrderOutcome {
  readonly order: OrderDto;
  readonly message: string;
}

/**
 * A delivery action's result. §6.9–§6.12 all return the `DeliveryRecordDto`
 * (not the order), so the details page reloads the order afterwards to pick up
 * the status/payment changes those actions cause.
 */
export interface AdminDeliveryOutcome {
  readonly delivery: DeliveryRecordDto;
  readonly message: string;
}

/**
 * The admin order endpoints (`/api/v1/admin/orders`, §6.1–§6.13).
 *
 * Every method maps to exactly one documented endpoint. The API is the only
 * authority on legal transitions and on money: it rejects an illegal move with
 * a 409/400 whose Arabic message is surfaced as-is, and it recomputes totals
 * and prices — this service never derives them.
 */
@Injectable({ providedIn: 'root' })
export class AdminOrdersService {
  private readonly api = inject(ApiService);

  /** §6.1 — paged list, newest first (30/page by default, max 100). */
  list(query: AdminOrderQuery = {}): Observable<PagedResponse<OrderListItemDto>> {
    return this.api.get<PagedResponse<OrderListItemDto>>(ADMIN_ORDERS_BASE, {
      params: {
        page: query.page,
        pageSize: query.pageSize,
        status: query.status,
        date: query.date,
        search: query.search,
      },
    });
  }

  /** §6.2 — full snapshot of one order. */
  get(orderNumber: string): Observable<OrderDto> {
    return this.api.get<OrderDto>(this.orderUrl(orderNumber));
  }

  /** §6.3 — `PendingConfirmation → InProgress` (ASAP) / `→ Scheduled`. */
  confirm(orderNumber: string): Observable<AdminOrderOutcome> {
    return this.act('POST', orderNumber, '/confirm');
  }

  /** §6.4 — generic move; the API rejects an illegal transition and cancel. */
  transitionStatus(orderNumber: string, status: OrderStatus): Observable<AdminOrderOutcome> {
    const body: TransitionOrderStatusRequest = { status };
    return this.act('POST', orderNumber, '/status', body);
  }

  /** §6.5 — new quantity; the API recomputes the line and the totals. */
  updateItemQuantity(
    orderNumber: string,
    itemId: number,
    quantity: number,
  ): Observable<AdminOrderOutcome> {
    const body: AdminUpdateOrderItemRequest = { quantity };
    return this.act('PUT', orderNumber, `/items/${itemId}`, body);
  }

  /** §6.6 — remove an item whose product is unavailable/inactive. */
  deleteItem(orderNumber: string, itemId: number): Observable<AdminOrderOutcome> {
    const body: OrderItemDecisionRequest = { choice: 'Delete' };
    return this.act('DELETE', orderNumber, `/items/${itemId}`, body);
  }

  /** §6.7 — record the packed weight; the API sets the final price. */
  fixWeight(
    orderNumber: string,
    itemId: number,
    actualWeightKg: number,
  ): Observable<AdminOrderOutcome> {
    const body: FixOrderWeightRequest = { itemId, actualWeightKg };
    return this.act('POST', orderNumber, '/fix-weight', body);
  }

  /** §6.8 — staff cancel with a mandatory reason. */
  cancel(orderNumber: string, reason: string): Observable<AdminOrderOutcome> {
    const body: CancelOrderRequest = { reason };
    return this.act('POST', orderNumber, '/cancel', body);
  }

  /**
   * §6.13 — the delivery record (courier, times, failure info), read-only.
   * 404s when the order has no delivery row yet (no courier assigned), which
   * the details page treats as "no delivery info" rather than an error.
   */
  getDelivery(orderNumber: string): Observable<DeliveryRecordDto> {
    return this.api.get<DeliveryRecordDto>(`${this.orderUrl(orderNumber)}/delivery`);
  }

  /**
   * §6.9 — assign/reassign a courier. Creates the delivery row; reassigning
   * clears any previous failure. The API 409s when the order is not
   * `InProgress`, when the courier is missing, or when the courier is inactive
   * (a missing courier is a 409, not a 404).
   */
  assignCourier(orderNumber: string, courierId: number): Observable<AdminDeliveryOutcome> {
    const body: AssignCourierRequest = { courierId };
    return this.actDelivery('POST', orderNumber, '/assign-courier', body);
  }

  /** §6.10 — mark delivered; the API transitions `InProgress → Completed`. */
  deliver(orderNumber: string): Observable<AdminDeliveryOutcome> {
    return this.actDelivery('POST', orderNumber, '/deliver');
  }

  /**
   * §6.11 — cash on delivery. The API only accepts the **assigned, active**
   * courier and an amount equal to `FinalTotal`; any mismatch is a 400 whose
   * Arabic message is surfaced verbatim.
   */
  collectPayment(
    orderNumber: string,
    amountCollected: number,
    collectedByCourierId: number,
  ): Observable<AdminDeliveryOutcome> {
    const body: CollectPaymentRequest = { amountCollected, collectedByCourierId };
    return this.actDelivery('POST', orderNumber, '/collect-payment', body);
  }

  /**
   * §6.12 — record a failed delivery. The reason id comes from §7.16 (never
   * hardcoded); `note` is optional.
   */
  deliveryFailed(
    orderNumber: string,
    deliveryFailureReasonId: number,
    note?: string | null,
  ): Observable<AdminDeliveryOutcome> {
    const body: DeliveryFailedRequest = { deliveryFailureReasonId, note: note || null };
    return this.actDelivery('POST', orderNumber, '/delivery-failed', body);
  }

  private orderUrl(orderNumber: string): string {
    return `${ADMIN_ORDERS_BASE}/${encodeURIComponent(orderNumber)}`;
  }

  private act(
    method: ApiMethod,
    orderNumber: string,
    suffix: string,
    body?: unknown,
  ): Observable<AdminOrderOutcome> {
    return this.api
      .requestEnvelope<OrderDto>(method, `${this.orderUrl(orderNumber)}${suffix}`, body)
      .pipe(
        map((envelope) => {
          if (!envelope.data) {
            throw createApiError({
              status: 0,
              kind: 'unknown',
              message: envelope.message || 'مفيش بيانات راجعة من السيرفر.',
            });
          }
          return { order: envelope.data, message: envelope.message };
        }),
      );
  }

  /** §6.9–§6.12 all return the delivery record, not the order. */
  private actDelivery(
    method: ApiMethod,
    orderNumber: string,
    suffix: string,
    body?: unknown,
  ): Observable<AdminDeliveryOutcome> {
    return this.api
      .requestEnvelope<DeliveryRecordDto>(method, `${this.orderUrl(orderNumber)}${suffix}`, body)
      .pipe(
        map((envelope) => {
          if (!envelope.data) {
            throw createApiError({
              status: 0,
              kind: 'unknown',
              message: envelope.message || 'مفيش بيانات راجعة من السيرفر.',
            });
          }
          return { delivery: envelope.data, message: envelope.message };
        }),
      );
  }
}
