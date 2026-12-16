import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Bell,
  CircleCheck,
  LucideAngularModule,
  RefreshCw,
  RotateCcw,
  Search,
  TriangleAlert,
  X,
} from 'lucide-angular';
import {
  AdminNotificationsService,
  PagedResponse,
  TelegramNotificationDto,
  TelegramNotificationStatus,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount, formatDateTime } from '@shared/utils';

/** The API's default page size (§8.1) — 30 per page. */
const PAGE_SIZE = 30;
const TOAST_MS = 5000;

/** Arabic copy for the four wire statuses (§8 note). */
const STATUS_LABEL: Record<TelegramNotificationStatus, string> = {
  0: 'تم الإرسال',
  1: 'فشل',
  2: 'أُعيدت المحاولة',
  3: 'بانتظار الإرسال',
};

/** Chip class per status, on top of the shared `.status` base. */
const STATUS_CLASS: Record<TelegramNotificationStatus, string> = {
  0: 'n-sent',
  1: 'n-failed',
  2: 'n-retried',
  3: 'n-pending',
};

interface StatusFilter {
  /** `null` is "الكل". */
  readonly value: TelegramNotificationStatus | null;
  readonly label: string;
}

const STATUS_FILTERS: readonly StatusFilter[] = [
  { value: null, label: 'الكل' },
  { value: TelegramNotificationStatus.Pending, label: 'بانتظار الإرسال' },
  { value: TelegramNotificationStatus.Sent, label: 'تم الإرسال' },
  { value: TelegramNotificationStatus.Failed, label: 'فشل' },
];

interface Toast {
  readonly kind: 'ok' | 'err';
  readonly text: string;
}

/**
 * Telegram notifications (`/notifications`) — `GET` §8.1 and retry §8.2.
 *
 * These rows are the outbox: one per order, sent to Telegram in the background.
 * A Telegram failure is **only** a notification failure — it never blocks or
 * cancels the order, and the copy here says so. Retry (§8.2) re-queues a
 * `Failed` row; the API answers 409 (with its own Arabic message) when the row
 * is not `Failed`, and that message is shown verbatim.
 *
 * The DTO exposes only `OrderNumber`, `Status`, `RetryCount`, `NextRetryAt` and
 * `SentAt` — there is no created-at or last-error field, so this screen shows
 * exactly those.
 */
@Component({
  selector: 'mp-notifications-page',
  imports: [LucideAngularModule],
  providers: [provideIcons({ Bell, CircleCheck, RefreshCw, RotateCcw, Search, TriangleAlert, X })],
  templateUrl: './notifications-page.html',
  styleUrl: './notifications-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationsPage {
  private readonly notifications = inject(AdminNotificationsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly filters = STATUS_FILTERS;
  protected readonly statusLabel = STATUS_LABEL;
  protected readonly statusClass = STATUS_CLASS;
  protected readonly failedStatus = TelegramNotificationStatus.Failed;

  protected readonly formatAmount = formatAmount;
  protected readonly formatDateTime = formatDateTime;

  protected readonly data = signal<PagedResponse<TelegramNotificationDto> | null>(null);
  protected readonly loading = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly statusFilter = signal<TelegramNotificationStatus | null>(null);
  protected readonly searchBox = signal('');
  protected readonly searchText = signal('');
  /** The row currently being retried (its button is disabled). */
  protected readonly retryingId = signal<number | null>(null);
  protected readonly toast = signal<Toast | null>(null);

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly items = computed<readonly TelegramNotificationDto[]>(
    () => this.data()?.items ?? [],
  );
  protected readonly totalPages = computed(() => this.data()?.totalPages ?? 0);
  protected readonly totalCount = computed(() => this.data()?.totalCount ?? 0);
  protected readonly hasFilters = computed(
    () => this.statusFilter() !== null || this.searchText() !== '',
  );

  constructor() {
    this.load(1);
    this.destroyRef.onDestroy(() => clearTimeout(this.toastTimer));
  }

  protected isFailed(notification: TelegramNotificationDto): boolean {
    return notification.status === TelegramNotificationStatus.Failed;
  }

  protected setFilter(value: TelegramNotificationStatus | null): void {
    if (this.statusFilter() === value) return;
    this.statusFilter.set(value);
    this.load(1);
  }

  protected onSearchInput(event: Event): void {
    this.searchBox.set((event.target as HTMLInputElement).value);
  }

  protected onSearchSubmit(event: Event): void {
    event.preventDefault();
    this.searchText.set(this.searchBox().trim());
    this.load(1);
  }

  protected clearSearch(): void {
    this.searchBox.set('');
    if (this.searchText() === '') return;
    this.searchText.set('');
    this.load(1);
  }

  protected reload(): void {
    this.load(this.page());
  }

  protected goToPage(page: number): void {
    if (page < 1 || (this.totalPages() && page > this.totalPages())) return;
    this.load(page);
  }

  protected retry(notification: TelegramNotificationDto): void {
    if (this.retryingId() !== null) return;
    this.retryingId.set(notification.id);
    this.notifications
      .retry(notification.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.retryingId.set(null);
          this.showToast('ok', outcome.message);
          this.load(this.page());
        },
        error: (error: unknown) => {
          this.retryingId.set(null);
          this.showToast('err', this.describe(error));
        },
      });
  }

  protected dismissToast(): void {
    clearTimeout(this.toastTimer);
    this.toast.set(null);
  }

  // --- internals -----------------------------------------------------------

  private load(page: number): void {
    this.loading.set(true);
    this.errorText.set(null);
    const status = this.statusFilter();
    const orderNumber = this.searchText();
    this.notifications
      .list({
        page,
        pageSize: PAGE_SIZE,
        status: status === null ? undefined : status,
        orderNumber: orderNumber || undefined,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.data.set(result);
          this.page.set(result?.page ?? page);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.data.set(null);
          this.errorText.set(this.describe(error));
        },
      });
  }

  private showToast(kind: Toast['kind'], text: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ kind, text });
    this.toastTimer = setTimeout(() => this.toast.set(null), TOAST_MS);
  }

  /** The API's own Arabic explanation, else plain-Arabic guidance. */
  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
