import { PagedQuery } from './api-response.models';
import { TelegramNotificationStatus } from './enums';

export interface TelegramNotificationDto {
  id: number;
  orderNumber: string;
  status: TelegramNotificationStatus;
  retryCount: number;
  /** UTC. */
  nextRetryAt: string | null;
  /** UTC. */
  sentAt: string | null;
}

export interface TelegramNotificationQuery extends PagedQuery {
  status?: TelegramNotificationStatus;
  orderNumber?: string;
}
