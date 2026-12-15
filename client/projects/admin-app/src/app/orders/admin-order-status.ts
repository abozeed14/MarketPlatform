import { DeliveryType, OrderStatus, PaymentStatus } from '@shared/data-access';

/**
 * Admin-facing copy for the five order statuses. Deliberately different from the
 * customer wording (`ORDER_STATUS_LABEL` in `@shared/utils`): staff think in
 * "بانتظار التأكيد / قيد التنفيذ", customers in "قيد التأكيد / في الطريق".
 * Kept in the admin app so the two vocabularies never get mixed up.
 */
export const ADMIN_STATUS_LABEL: Record<OrderStatus, string> = {
  0: 'بانتظار التأكيد',
  1: 'مجدول',
  2: 'قيد التنفيذ',
  3: 'مكتمل',
  4: 'ملغي',
};

/**
 * Chip class per status, on top of the shared `.status` base from
 * `_order.scss`. Every colour comes from the shared tokens (`--amber`,
 * `--secondary`, `--brand`, `--success`, `--offer`), so each status reads
 * differently at a glance.
 */
export const ADMIN_STATUS_CLASS: Record<OrderStatus, string> = {
  0: 'st-pend',
  1: 'st-sched',
  2: 'st-prog',
  3: 'st-done',
  4: 'st-canc',
};

export interface AdminStatusFilter {
  /** `null` is "الكل". */
  readonly value: OrderStatus | null;
  readonly label: string;
}

/** The status filter, in the order the brief lists it. */
export const ADMIN_STATUS_FILTERS: readonly AdminStatusFilter[] = [
  { value: null, label: 'الكل' },
  { value: 0, label: 'بانتظار التأكيد' },
  { value: 1, label: 'مجدول' },
  { value: 2, label: 'قيد التنفيذ' },
  { value: 3, label: 'مكتمل' },
  { value: 4, label: 'ملغي' },
];

/** `فوري` / `مجدول`. */
export function deliveryTypeLabel(type: DeliveryType): string {
  return type === DeliveryType.Scheduled ? 'مجدول' : 'فوري';
}

/**
 * Payment copy for the cash-on-delivery flow. `Pending` means the order is not
 * paid yet (cash is collected on delivery), not that payment failed.
 */
export const ADMIN_PAYMENT_LABEL: Record<PaymentStatus, string> = {
  0: 'غير مدفوع',
  1: 'مدفوع',
  2: 'فشل الدفع',
};
