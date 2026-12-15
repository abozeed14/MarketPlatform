import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ClipboardList, LucideAngularModule, RefreshCw, Search, X } from 'lucide-angular';
import { interval } from 'rxjs';
import {
  AdminOrderQuery,
  AdminOrdersService,
  OrderListItemDto,
  OrderStatus,
  PagedResponse,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount, formatDateTime, formatEgp } from '@shared/utils';
import {
  ADMIN_STATUS_CLASS,
  ADMIN_STATUS_FILTERS,
  ADMIN_STATUS_LABEL,
  AdminStatusFilter,
  deliveryTypeLabel,
} from './admin-order-status';

/** The API's default page size (§6.1) — 30 per page. */
const PAGE_SIZE = 30;
/** Background refresh cadence. The list is destroyed when an order is opened. */
const AUTO_REFRESH_MS = 30_000;

/**
 * Orders list (`/orders`) — `GET /api/v1/admin/orders` (§6.1), newest first.
 *
 * Filter by status and search (order number / customer phone — both are
 * server-side per the contract) and page through the results. A manual refresh
 * plus a quiet 30-second auto-refresh keep new orders visible; the auto-refresh
 * only updates in place, so it never disturbs the page. Opening an order
 * navigates to the details route, which destroys this component and its timer.
 *
 * Everything shown (totals, times, status) is rendered from the API response —
 * nothing is computed here.
 */
@Component({
  selector: 'mp-orders-list-page',
  imports: [RouterLink, LucideAngularModule],
  providers: [provideIcons({ ClipboardList, RefreshCw, Search, X })],
  templateUrl: './orders-list-page.html',
  styleUrl: './orders-list-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrdersListPage {
  private readonly adminOrders = inject(AdminOrdersService);
  private readonly destroyRef = inject(DestroyRef);

  /** Exposed for the template's chip label / class lookups. */
  protected readonly filters = ADMIN_STATUS_FILTERS;
  protected readonly statusLabel = ADMIN_STATUS_LABEL;
  protected readonly statusClass = ADMIN_STATUS_CLASS;

  /** Exposed so the template only formats values the API returned. */
  protected readonly formatEgp = formatEgp;
  protected readonly formatAmount = formatAmount;
  protected readonly formatDateTime = formatDateTime;
  protected readonly deliveryTypeLabel = deliveryTypeLabel;

  protected readonly data = signal<PagedResponse<OrderListItemDto> | null>(null);
  protected readonly loading = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly page = signal(1);
  protected readonly statusFilter = signal<OrderStatus | null>(null);
  /** The value bound to the search box (typed by the user). */
  protected readonly searchBox = signal('');
  /** The value actually sent to the API (set on submit / clear). */
  protected readonly searchText = signal('');

  protected readonly items = computed<readonly OrderListItemDto[]>(() => this.data()?.items ?? []);
  protected readonly totalPages = computed(() => this.data()?.totalPages ?? 0);
  protected readonly totalCount = computed(() => this.data()?.totalCount ?? 0);
  protected readonly hasFilters = computed(
    () => this.statusFilter() !== null || this.searchText() !== '',
  );

  constructor() {
    this.load(1);
    interval(AUTO_REFRESH_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.load(this.page(), true));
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

  protected setFilter(filter: AdminStatusFilter): void {
    if (this.statusFilter() === filter.value) return;
    this.statusFilter.set(filter.value);
    this.load(1);
  }

  protected refresh(): void {
    this.load(this.page());
  }

  protected goToPage(page: number): void {
    const last = Math.max(this.totalPages(), 1);
    if (page < 1 || page > last || page === this.page()) return;
    this.load(page);
  }

  /**
   * Fetches one page. `silent` is the auto-refresh path: it keeps the current
   * list on screen and swallows a transient failure instead of blanking it.
   */
  private load(page: number, silent = false): void {
    if (silent && this.loading()) return;
    if (!silent) {
      this.loading.set(true);
      this.errorText.set(null);
    }

    const query: AdminOrderQuery = {
      page,
      pageSize: PAGE_SIZE,
      status: this.statusFilter() ?? undefined,
      search: this.searchText() || undefined,
    };

    this.adminOrders
      .list(query)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.data.set(data);
          this.page.set(data.page || page);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          if (silent) return;
          this.data.set(null);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /** The API's own Arabic explanation, else plain-Arabic guidance. */
  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
