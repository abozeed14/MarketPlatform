import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from '../api/api.service';
import { createApiError } from '../api/api-error';
import {
  PagedResponse,
  TelegramNotificationDto,
  TelegramNotificationQuery,
} from '../models';

const NOTIFICATIONS_BASE = '/api/v1/admin/notifications';

/**
 * A retried notification's result: the refreshed row plus the API's own Arabic
 * `message` for the toast — never copy invented on the client.
 */
export interface AdminNotificationOutcome {
  readonly notification: TelegramNotificationDto;
  readonly message: string;
}

/**
 * The admin Telegram-notification endpoints (`/api/v1/admin/notifications`,
 * §8.1–§8.2). These rows are the outbox: one per order, delivered in the
 * background. A Telegram failure never blocks or cancels the order.
 *
 * The API is the only authority: §8.2 re-queues a `Failed` row and answers a
 * 409 (with its own Arabic message) when the row is not `Failed`.
 */
@Injectable({ providedIn: 'root' })
export class AdminNotificationsService {
  private readonly api = inject(ApiService);

  /**
   * §8.1 — newest first. `status` and `orderNumber` are exact-match filters
   * (`orderNumber` is trimmed server-side). `status = 0` (Sent) is a valid
   * filter and is sent as-is.
   */
  list(
    query: TelegramNotificationQuery = {},
  ): Observable<PagedResponse<TelegramNotificationDto>> {
    return this.api.get<PagedResponse<TelegramNotificationDto>>(NOTIFICATIONS_BASE, {
      params: {
        page: query.page,
        pageSize: query.pageSize,
        status: query.status,
        orderNumber: query.orderNumber,
      },
    });
  }

  /** §8.2 — re-queue a `Failed` notification; 409 when it is not `Failed`. */
  retry(id: number): Observable<AdminNotificationOutcome> {
    return this.api
      .requestEnvelope<TelegramNotificationDto>(
        'POST',
        `${NOTIFICATIONS_BASE}/${encodeURIComponent(String(id))}/retry`,
      )
      .pipe(
        map((envelope) => {
          if (!envelope.data) {
            throw createApiError({
              status: 0,
              kind: 'unknown',
              message: envelope.message || 'مفيش بيانات راجعة من السيرفر.',
            });
          }
          return { notification: envelope.data, message: envelope.message };
        }),
      );
  }
}
