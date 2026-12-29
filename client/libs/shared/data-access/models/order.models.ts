import { PagedQuery } from './api-response.models';
import { CartItemRequest } from './cart.models';
import { ActorType, DeliveryType, OrderStatus, PaymentMethod, PaymentStatus, PricingType } from './enums';

export interface ZoneDto {
  id: number;
  name: string;
  deliveryFee: number;
  isActive: boolean;
}

export interface OrderAddressDto {
  addressId: number | null;
  zoneId: number;
  zoneName: string;
  details: string;
}

export interface OrderItemDto {
  id: number;
  productId: number;
  productName: string;
  quantity: number;
  pricingType?: PricingType;
  requestedWeightKg: number | null;
  /** `null` until the pack weight is recorded. */
  actualWeightKg: number | null;
  unitPrice: number;
  estimatedLineTotal: number;
  /** Equals the estimate at creation. */
  finalLineTotal: number;
  itemNote: string | null;
  isSubstituted: boolean;
}

export interface OrderDto {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  /** The MVP always delivers cash on delivery; the wire value is numeric. */
  paymentMethod: PaymentMethod;
  /** `null` until the order is cancelled; otherwise who cancelled it. */
  cancelledBy: ActorType | null;
  deliveryType: DeliveryType;
  items: OrderItemDto[];
  estimatedSubtotal: number;
  deliveryFee: number;
  estimatedTotal: number;
  currentTotal: number;
  /** `null` while any weighed item's actual weight is unfixed. */
  finalTotal: number | null;
  address: OrderAddressDto;
  slotId: number | null;
  /** UTC. */
  scheduledFor: string | null;
  orderNote: string | null;
  /** UTC. */
  createdAt: string;
}

/** Exactly one of `addressId` or (`zoneId` + `details`) must be supplied. */
export interface OrderAddressRequest {
  addressId?: number | null;
  zoneId?: number | null;
  details?: string | null;
}

export interface CreateOrderRequest {
  phone: string;
  /** Optional — the only mandatory checkout data is phone + delivery zone. */
  name?: string | null;
  address: OrderAddressRequest;
  deliveryType: DeliveryType;
  /** Required when `deliveryType` is `Scheduled`, must be null when `Asap`. */
  slotId?: number | null;
  items: CartItemRequest[];
  orderNote?: string | null;
}

/** `GET /api/v1/orders/available-slots?date=YYYY-MM-DD` */
export interface AvailableSlotDto {
  /** This is the `slotId` to send to `POST /orders`. */
  slotId: number;
  templateId: number;
  /** `null` means the slot applies to any zone. */
  zoneId: number | null;
  label: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** UTC. */
  startsAt: string;
  remainingCapacity: number;
}

export interface ZoneQuery extends PagedQuery {}

export interface TrackOrderQuery {
  phone: string;
}

/**
 * `POST /api/v1/orders/track-by-phone` — the guest self-service lookup.
 * The response says whether the phone owns an account (`Registered`), and only
 * for a phone without one returns its latest order (`GuestLatestOrder`) as the
 * minimal slice below. A phone with neither is a `NOT_FOUND` error.
 */
export type TrackByPhoneResult = 'Registered' | 'GuestLatestOrder';

/**
 * The deliberately small slice the lookup exposes for a guest's latest order:
 * status, timing and total only — never lines, address, name or notes.
 */
export interface TrackLatestOrderDto {
  status: OrderStatus;
  deliveryType: DeliveryType;
  /** UTC; null for ASAP orders. */
  scheduledFor: string | null;
  total: number;
  /** UTC. */
  createdAt: string;
}

export interface TrackByPhoneResponse {
  result: TrackByPhoneResult;
  /** Present only when `result` is `GuestLatestOrder`. */
  order: TrackLatestOrderDto | null;
}

// --- Admin ordering -------------------------------------------------------

export interface OrderListItemDto {
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  status: OrderStatus;
  deliveryType: DeliveryType;
  total: number;
  /** UTC. */
  createdAt: string;
  /** UTC. */
  scheduledFor: string | null;
}

export interface AdminOrderQuery extends PagedQuery {
  status?: OrderStatus;
  /** `yyyy-MM-dd`, matched on the Cairo calendar day. */
  date?: string;
  search?: string;
}

export interface TransitionOrderStatusRequest {
  status: OrderStatus;
}

export interface AdminUpdateOrderItemRequest {
  quantity: number;
}

export interface OrderItemDecisionRequest {
  choice: 'Delete' | 'Substitute';
  substituteProductId?: number | null;
}

export interface FixOrderWeightRequest {
  itemId: number;
  actualWeightKg: number;
}

export interface CancelOrderRequest {
  reason: string;
}

export interface AssignCourierRequest {
  courierId: number;
}

export interface CollectPaymentRequest {
  amountCollected: number;
  collectedByCourierId: number;
}

export interface DeliveryFailedRequest {
  deliveryFailureReasonId: number;
  note?: string | null;
}
