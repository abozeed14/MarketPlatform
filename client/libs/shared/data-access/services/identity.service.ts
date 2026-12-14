import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from '../api/api.service';
import {
  AddressDto,
  CreateAddressRequest,
  CustomerProfileDto,
  OrderListItemDto,
  PagedResponse,
  UpdateAddressRequest,
} from '../models';

const IDENTITY_BASE = '/api/v1/identity';

/**
 * The signed-in customer's own resources (`/api/v1/identity`).
 *
 * Every call needs a `Customer` token; the shared HTTP interceptor attaches it.
 * Login/logout live in `AuthService` — this service only reads/writes the
 * profile, the order history and the saved addresses.
 */
@Injectable({ providedIn: 'root' })
export class IdentityService {
  private readonly api = inject(ApiService);

  getProfile(): Observable<CustomerProfileDto> {
    return this.api.get<CustomerProfileDto>(`${IDENTITY_BASE}/me`);
  }

  /** The caller's own order history, newest first. */
  getMyOrders(page = 1, pageSize = 30): Observable<PagedResponse<OrderListItemDto>> {
    return this.api.get<PagedResponse<OrderListItemDto>>(`${IDENTITY_BASE}/orders`, {
      params: { page, pageSize },
    });
  }

  /** Saved addresses (the API caps a customer at five). */
  getAddresses(pageSize = 100): Observable<AddressDto[]> {
    return this.api
      .get<PagedResponse<AddressDto>>(`${IDENTITY_BASE}/addresses`, {
        params: { page: 1, pageSize },
      })
      .pipe(map((page) => page?.items ?? []));
  }

  createAddress(request: CreateAddressRequest): Observable<AddressDto> {
    return this.api.post<AddressDto>(`${IDENTITY_BASE}/addresses`, request);
  }

  updateAddress(id: number, request: UpdateAddressRequest): Observable<AddressDto> {
    return this.api.put<AddressDto>(`${IDENTITY_BASE}/addresses/${id}`, request);
  }

  /** The API answers with no `data` payload, so nothing is unwrapped. */
  deleteAddress(id: number): Observable<void> {
    return this.api.delete<void>(`${IDENTITY_BASE}/addresses/${id}`);
  }
}
