import type { DeliveryType, OrderStatus } from '@shared/data-access';

/**
 * Customer-facing copy for the five order statuses, reproduced from the
 * approved prototype. Shared by the tracking timeline and the order history so
 * the two never drift.
 *
 * `OrderStatus` / `DeliveryType` are imported as *types only* on purpose: that
 * keeps this module free of a runtime import cycle between the `utils` and
 * `data-access` barrels (the values here are keyed by the numeric wire values
 * declared in `models/enums.ts`: PendingConfirmation=0, Scheduled=1,
 * InProgress=2, Completed=3, Cancelled=4; Asap=0, Scheduled=1).
 */
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  0: 'قيد التأكيد',
  1: 'مجدول',
  2: 'في الطريق',
  3: 'تم التوصيل',
  4: 'ملغي',
};

/** The badge class from `_order.scss` that pairs with each status. */
export const ORDER_STATUS_CLASS: Record<OrderStatus, string> = {
  0: 'st-pend',
  1: 'st-pend',
  2: 'st-prog',
  3: 'st-done',
  4: 'st-canc',
};

export interface OrderStatusStep {
  readonly status: OrderStatus;
  readonly title: string;
  readonly detail: string;
}

/** The five timeline steps, in the order the prototype lists them. */
export const STATUS_FLOW: readonly OrderStatusStep[] = [
  { status: 0, title: 'تم استلام الطلب', detail: 'الطلب وصلنا وبيتراجع للتأكيد.' },
  { status: 1, title: 'تم الحجز في فترة التوصيل', detail: 'طلبك محجوز في الفترة اللي اخترتها.' },
  { status: 2, title: 'الطلب بيجهّز وفي الطريق', detail: 'بنغلّف طلبك والمندوب هيتحرك بيه.' },
  { status: 3, title: 'تم التوصيل', detail: 'الطلب وصل واتدفع كاش. بالهنا والشفا.' },
  { status: 4, title: 'الطلب اتلغى', detail: 'الطلب ده اتلغى ومش هيتوصل.' },
];

/**
 * The steps to render for one order, reproducing the prototype's rules:
 * a cancelled order shows only "received" then "cancelled"; a scheduled order
 * keeps the booking step until it completes; anything else skips it.
 */
export function timelineSteps(
  deliveryType: DeliveryType,
  status: OrderStatus,
): readonly OrderStatusStep[] {
  if (status === 4) return [STATUS_FLOW[0], STATUS_FLOW[4]];
  if (deliveryType === 1 && status !== 3) return [STATUS_FLOW[0], STATUS_FLOW[1], STATUS_FLOW[2], STATUS_FLOW[3]];
  return [STATUS_FLOW[0], STATUS_FLOW[2], STATUS_FLOW[3]];
}

/**
 * The timeline class for a step: `done` behind the current one, `now` on it
 * (or `done` when already completed), `dim` ahead of it.
 */
export function timelineClass(
  index: number,
  currentIndex: number,
  status: OrderStatus,
): 'done' | 'now' | 'dim' {
  if (index > currentIndex) return 'dim';
  if (index < currentIndex) return 'done';
  return status === 3 ? 'done' : 'now';
}
