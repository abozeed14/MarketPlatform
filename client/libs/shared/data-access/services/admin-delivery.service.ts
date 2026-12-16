import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiMethod, ApiService } from '../api/api.service';
import { createApiError } from '../api/api-error';
import {
  CourierDto,
  CreateCourierRequest,
  CreateDeliverySlotTemplateRequest,
  CreateZoneRequest,
  DeliveryFailureReasonDto,
  DeliveryQuery,
  DeliverySlotTemplateDto,
  GeneratedSlotInstancesDto,
  PagedResponse,
  SetActiveRequest,
  SlotInstanceDto,
  StoreSettingsDto,
  UpdateCourierRequest,
  UpdateDeliverySlotTemplateRequest,
  UpdateStoreSettingsRequest,
  UpdateZoneRequest,
  ZoneDto,
} from '../models';

/** Zones, couriers and store settings (§7.1–§7.5, §7.12–§7.18). */
const ADMIN_BASE = '/api/v1/admin';
/** Slot templates, slot instances and failure reasons (§7.6–§7.11, §7.16). */
const DELIVERY_BASE = '/api/v1/admin/delivery';

/** A write that returns the refreshed entity, plus the API's own Arabic message. */
export interface AdminZoneOutcome {
  readonly zone: ZoneDto;
  readonly message: string;
}

export interface AdminSlotTemplateOutcome {
  readonly template: DeliverySlotTemplateDto;
  readonly message: string;
}

export interface AdminCourierOutcome {
  readonly courier: CourierDto;
  readonly message: string;
}

export interface AdminStoreSettingsOutcome {
  readonly settings: StoreSettingsDto;
  readonly message: string;
}

export interface AdminGenerateSlotsOutcome {
  readonly result: GeneratedSlotInstancesDto;
  readonly message: string;
}

/**
 * The `PATCH …/active` endpoints (§7.5/§7.9/§7.15) return **no `data` payload**
 * at all, so their outcome carries only the API's `message` for the toast.
 */
export interface AdminDeliveryMessage {
  readonly message: string;
}

/**
 * The admin delivery endpoints (contract §7).
 *
 * Every method maps to exactly one documented endpoint. The API is the only
 * authority on validation and money: it rejects a bad payload with a 400 whose
 * Arabic message is surfaced as-is, and it stores the zone fee — this service
 * never derives a value. Slot template times are Cairo wall-clock `TimeOnly`
 * values (the 12:00–20:00 window); they are sent as `HH:mm:ss` and never run
 * through a timezone conversion.
 */
@Injectable({ providedIn: 'root' })
export class AdminDeliveryService {
  private readonly api = inject(ApiService);

  // --- zones (§7.1–§7.5) ---------------------------------------------------

  /** §7.1 — all zones, inactive ones included (`activeOnly = false` on the API). */
  listZones(query: DeliveryQuery = {}): Observable<PagedResponse<ZoneDto>> {
    return this.api.get<PagedResponse<ZoneDto>>(`${ADMIN_BASE}/zones`, {
      params: { page: query.page, pageSize: query.pageSize },
    });
  }

  /** §7.3 — creates a zone (always created active). */
  createZone(request: CreateZoneRequest): Observable<AdminZoneOutcome> {
    return this.act<ZoneDto>('POST', `${ADMIN_BASE}/zones`, request).pipe(
      map((result) => ({ zone: result.data, message: result.message })),
    );
  }

  /** §7.4 — partial update; at least one field must be supplied. */
  updateZone(id: number, request: UpdateZoneRequest): Observable<AdminZoneOutcome> {
    return this.act<ZoneDto>('PUT', this.zoneUrl(id), request).pipe(
      map((result) => ({ zone: result.data, message: result.message })),
    );
  }

  /** §7.5 — activate/deactivate; `isActive` is always sent explicitly. */
  setZoneActive(id: number, isActive: boolean): Observable<AdminDeliveryMessage> {
    const body: SetActiveRequest = { isActive };
    return this.message('PATCH', `${this.zoneUrl(id)}/active`, body);
  }

  // --- slot templates (§7.6–§7.9) -----------------------------------------

  /** §7.6 — all templates, ordered by start time. */
  listSlotTemplates(query: DeliveryQuery = {}): Observable<PagedResponse<DeliverySlotTemplateDto>> {
    return this.api.get<PagedResponse<DeliverySlotTemplateDto>>(`${DELIVERY_BASE}/slot-templates`, {
      params: { page: query.page, pageSize: query.pageSize },
    });
  }

  /** §7.7 — creates a template; 12:00–20:00 window, capacity ≥ 1, no overlap. */
  createSlotTemplate(
    request: CreateDeliverySlotTemplateRequest,
  ): Observable<AdminSlotTemplateOutcome> {
    return this.act<DeliverySlotTemplateDto>(
      'POST',
      `${DELIVERY_BASE}/slot-templates`,
      this.slotTemplateBody(request),
    ).pipe(map((result) => ({ template: result.data, message: result.message })));
  }

  /** §7.8 — full update (all fields required). */
  updateSlotTemplate(
    id: number,
    request: UpdateDeliverySlotTemplateRequest,
  ): Observable<AdminSlotTemplateOutcome> {
    return this.act<DeliverySlotTemplateDto>(
      'PUT',
      `${DELIVERY_BASE}/slot-templates/${encodeURIComponent(String(id))}`,
      this.slotTemplateBody(request),
    ).pipe(map((result) => ({ template: result.data, message: result.message })));
  }

  /** §7.9 — activate/deactivate; re-activation re-validates on the API. */
  setSlotTemplateActive(id: number, isActive: boolean): Observable<AdminDeliveryMessage> {
    const body: SetActiveRequest = { isActive };
    return this.message(
      'PATCH',
      `${DELIVERY_BASE}/slot-templates/${encodeURIComponent(String(id))}/active`,
      body,
    );
  }

  // --- slot instances (§7.10–§7.11) ---------------------------------------

  /** §7.10 — instances of one day (today or tomorrow, Cairo calendar). */
  listSlotInstances(date: string, query: DeliveryQuery = {}): Observable<PagedResponse<SlotInstanceDto>> {
    return this.api.get<PagedResponse<SlotInstanceDto>>(`${DELIVERY_BASE}/slot-instances`, {
      params: { date, page: query.page, pageSize: query.pageSize },
    });
  }

  /** §7.11 — creates one instance per active template for the date (idempotent). */
  generateSlotInstances(date: string): Observable<AdminGenerateSlotsOutcome> {
    return this.act<GeneratedSlotInstancesDto>('POST', `${DELIVERY_BASE}/slot-instances/generate`, {
      date,
    }).pipe(map((result) => ({ result: result.data, message: result.message })));
  }

  // --- couriers (§7.12–§7.15) ---------------------------------------------

  /** §7.12 — all couriers, ordered by name. */
  listCouriers(query: DeliveryQuery = {}): Observable<PagedResponse<CourierDto>> {
    return this.api.get<PagedResponse<CourierDto>>(`${ADMIN_BASE}/couriers`, {
      params: { page: query.page, pageSize: query.pageSize },
    });
  }

  /** §7.13 — creates a courier (always created active). */
  createCourier(request: CreateCourierRequest): Observable<AdminCourierOutcome> {
    return this.act<CourierDto>('POST', `${ADMIN_BASE}/couriers`, request).pipe(
      map((result) => ({ courier: result.data, message: result.message })),
    );
  }

  /** §7.14 — full update (`name` and `phone` both required). */
  updateCourier(id: number, request: UpdateCourierRequest): Observable<AdminCourierOutcome> {
    return this.act<CourierDto>('PUT', `${ADMIN_BASE}/couriers/${encodeURIComponent(String(id))}`, request).pipe(
      map((result) => ({ courier: result.data, message: result.message })),
    );
  }

  /** §7.15 — activate/deactivate; only active couriers can be assigned. */
  setCourierActive(id: number, isActive: boolean): Observable<AdminDeliveryMessage> {
    const body: SetActiveRequest = { isActive };
    return this.message('PATCH', `${ADMIN_BASE}/couriers/${encodeURIComponent(String(id))}/active`, body);
  }

  // --- failure reasons (§7.16) --------------------------------------------

  /**
   * §7.16 — the active delivery-failure reasons. The ids must never be
   * hardcoded: staff pick one of these labels, and its `id` is sent to §6.12.
   */
  listFailureReasons(pageSize = 100): Observable<DeliveryFailureReasonDto[]> {
    return this.api
      .get<PagedResponse<DeliveryFailureReasonDto>>(`${DELIVERY_BASE}/failure-reasons`, {
        params: { page: 1, pageSize },
      })
      .pipe(map((page) => page?.items ?? []));
  }

  // --- store settings (§7.17–§7.18) ---------------------------------------

  /** §7.17 — the free-delivery toggle + threshold (never 404s). */
  getSettings(): Observable<StoreSettingsDto> {
    return this.api.get<StoreSettingsDto>(`${ADMIN_BASE}/settings`);
  }

  /** §7.18 — upserts the settings; threshold must be ≥ 0. */
  updateSettings(request: UpdateStoreSettingsRequest): Observable<AdminStoreSettingsOutcome> {
    return this.act<StoreSettingsDto>('PUT', `${ADMIN_BASE}/settings`, request).pipe(
      map((result) => ({ settings: result.data, message: result.message })),
    );
  }

  // --- internals -----------------------------------------------------------

  private zoneUrl(id: number): string {
    return `${ADMIN_BASE}/zones/${encodeURIComponent(String(id))}`;
  }

  /**
   * `TimeOnly` is serialized as `HH:mm:ss`. A form's `<input type="time">` gives
   * `HH:mm`, so pad the seconds — the API accepts either, but staying on one
   * shape keeps the request predictable.
   */
  private slotTemplateBody(
    request: CreateDeliverySlotTemplateRequest | UpdateDeliverySlotTemplateRequest,
  ): Record<string, unknown> {
    return {
      zoneId: request.zoneId ?? null,
      label: request.label,
      startTime: toHms(request.startTime),
      endTime: toHms(request.endTime),
      maxOrdersPerSlot: request.maxOrdersPerSlot,
    };
  }

  private act<T>(
    method: ApiMethod,
    path: string,
    body?: unknown,
  ): Observable<{ data: T; message: string }> {
    return this.api.requestEnvelope<T>(method, path, body).pipe(
      map((envelope) => {
        if (envelope.data === null || envelope.data === undefined) {
          throw createApiError({
            status: 0,
            kind: 'unknown',
            message: envelope.message || 'مفيش بيانات راجعة من السيرفر.',
          });
        }
        return { data: envelope.data, message: envelope.message };
      }),
    );
  }

  /** For endpoints whose success envelope carries no `data` (the active toggles). */
  private message(
    method: ApiMethod,
    path: string,
    body?: unknown,
  ): Observable<AdminDeliveryMessage> {
    return this.api
      .requestEnvelope<unknown>(method, path, body)
      .pipe(map((envelope) => ({ message: envelope.message })));
  }
}

/** Normalizes a `HH:mm` / `HH:mm:ss` value to `HH:mm:ss` (the API's wire shape). */
function toHms(value: string): string {
  const trimmed = value.trim();
  if (/^\d{1,2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`;
  return trimmed;
}
