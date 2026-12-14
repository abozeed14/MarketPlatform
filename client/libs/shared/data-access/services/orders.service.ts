import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from '../api/api.service';
import {
  AvailableSlotDto,
  CreateOrderRequest,
  OrderDto,
  PagedResponse,
  ZoneDto,
} from '../models';

const ORDERS_BASE = '/api/v1/orders';

/**
 * The customer order endpoints (`/api/v1/orders`).
 *
 * Totals, delivery fees and the order number are all produced by the API; this
 * service only moves the request and the response. Tracking and cancelling are
 * phone-bound by design — an order number alone never opens or cancels an order.
 */
@Injectable({ providedIn: 'root' })
export class OrdersService {
  private readonly api = inject(ApiService);

  /** Active delivery zones for checkout (pageSize 100 is the API maximum). */
  getZones(pageSize = 100): Observable<ZoneDto[]> {
    return this.api
      .get<PagedResponse<ZoneDto>>(`${ORDERS_BASE}/zones`, { params: { page: 1, pageSize } })
      .pipe(map((page) => page?.items ?? []));
  }

  /**
   * Bookable two-hour slots for one date (`YYYY-MM-DD`, Cairo calendar). The
   * API already drops full slots and slots starting less than two hours from
   * now, and only accepts today or tomorrow.
   */
  getAvailableSlots(date: string): Observable<AvailableSlotDto[]> {
    return this.api
      .get<AvailableSlotDto[]>(`${ORDERS_BASE}/available-slots`, { params: { date } })
      .pipe(map((slots) => slots ?? []));
  }

  createOrder(request: CreateOrderRequest): Observable<OrderDto> {
    return this.api.post<OrderDto>(ORDERS_BASE, request);
  }

  /** Tracking requires the order number **and** the phone used to order. */
  track(orderNumber: string, phone: string): Observable<OrderDto> {
    return this.api.get<OrderDto>(`${ORDERS_BASE}/${encodeURIComponent(orderNumber)}`, {
      params: { phone },
    });
  }

  /** The API allows a customer cancel only while the order is `PendingConfirmation`. */
  cancel(orderNumber: string, phone: string): Observable<OrderDto> {
    return this.api.post<OrderDto>(
      `${ORDERS_BASE}/${encodeURIComponent(orderNumber)}/cancel`,
      undefined,
      { params: { phone } },
    );
  }
}
