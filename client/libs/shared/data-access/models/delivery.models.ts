import { PagedQuery } from './api-response.models';
import { PaymentStatus } from './enums';

export interface DeliveryRecordDto {
  orderNumber: string;
  courierId: number;
  courierName: string;
  courierPhone: string;
  /** UTC. */
  assignedAt: string;
  /** UTC. */
  deliveredAt: string | null;
  deliveryFailureReasonId: number | null;
  /** Arabic label. */
  deliveryFailureReason: string | null;
  /** UTC. */
  deliveryFailedAt: string | null;
  paymentStatus: PaymentStatus;
}

export interface DeliverySlotTemplateDto {
  id: number;
  /** `null` applies to all zones. */
  zoneId: number | null;
  label: string;
  /** `HH:mm:ss` — 12:00–20:00 window. */
  startTime: string;
  endTime: string;
  maxOrdersPerSlot: number;
  isActive: boolean;
}

export interface SlotInstanceDto {
  id: number;
  templateId: number;
  /** `YYYY-MM-DD`. */
  date: string;
  label: string;
  startTime: string;
  endTime: string;
  reservedCount: number;
  capacity: number;
  isFull: boolean;
}

export interface CourierDto {
  id: number;
  name: string;
  phone: string;
  notes: string | null;
  isActive: boolean;
}

export interface DeliveryQuery extends PagedQuery {}

export interface CreateZoneRequest {
  name: string;
  deliveryFee: number;
}

/** Partial update — at least one field must be supplied. */
export interface UpdateZoneRequest {
  name?: string | null;
  deliveryFee?: number | null;
}

/** `bool` is non-nullable on the server — always send `isActive` explicitly. */
export interface SetActiveRequest {
  isActive: boolean;
}

export interface CreateDeliverySlotTemplateRequest {
  zoneId?: number | null;
  label: string;
  startTime: string;
  endTime: string;
  maxOrdersPerSlot: number;
}

export interface UpdateDeliverySlotTemplateRequest {
  zoneId?: number | null;
  label: string;
  startTime: string;
  endTime: string;
  maxOrdersPerSlot: number;
}

export interface GenerateSlotInstancesRequest {
  /** `YYYY-MM-DD`, today or tomorrow (Cairo time). */
  date: string;
}

export interface GeneratedSlotInstancesDto {
  date: string;
  createdCount: number;
}

export interface CreateCourierRequest {
  name: string;
  phone: string;
  notes?: string | null;
}

export interface UpdateCourierRequest {
  name: string;
  phone: string;
  notes?: string | null;
}

/**
 * A delivery-failure reason (§7.16). Ids are **never** hardcoded on the client —
 * the list is read from `GET /api/v1/admin/delivery/failure-reasons`.
 */
export interface DeliveryFailureReasonDto {
  id: number;
  /** Arabic label, mapped from the entity's `ReasonAr`. */
  nameAr: string;
  isActive: boolean;
}

/** Store settings (§7.17/§7.18): free-delivery toggle + threshold in EGP. */
export interface StoreSettingsDto {
  freeDeliveryEnabled: boolean;
  freeDeliveryThreshold: number;
}

/** `PUT /api/v1/admin/settings` — the threshold must be ≥ 0 (2 dp on the server). */
export interface UpdateStoreSettingsRequest {
  freeDeliveryEnabled: boolean;
  freeDeliveryThreshold: number;
}
