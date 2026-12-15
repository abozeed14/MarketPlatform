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
import { FileText, LucideAngularModule } from 'lucide-angular';
import { AuthService } from '@shared/auth';
import {
  IdentityService,
  OrderListItemDto,
  PagedResponse,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import {
  ORDER_STATUS_CLASS,
  ORDER_STATUS_LABEL,
  formatAmount,
  formatDateTime,
  formatEgp,
} from '@shared/utils';
import { TrackPage } from '../track/track-page';

/** Page size for the history list (the API's default). */
const PAGE_SIZE = 30;

/**
 * Order history / tracking (`/orders`) — serves both audiences.
 *
 * A signed-in customer sees their own orders from `GET /identity/orders`; every
 * number, status and timestamp comes from the API. The guest sees the tracking
 * form (number **and** phone — a number alone never opens an order) reusing the
 * same tracking view as `/track`. Nothing is calculated here.
 */
@Component({
  selector: 'mp-orders-page',
  imports: [RouterLink, TrackPage, LucideAngularModule],
  providers: [provideIcons({ FileText })],
  templateUrl: './orders-page.html',
  styleUrl: './orders-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrdersPage {
  private readonly identity = inject(IdentityService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  /** Signed-in customers get the list; everyone else gets the tracking form. */
  protected readonly isCustomer = computed(() => this.auth.role() === 'Customer');

  /** Exposed for the template's badge label / class lookup. */
  protected readonly statusLabel = ORDER_STATUS_LABEL;
  protected readonly statusClass = ORDER_STATUS_CLASS;

  /** Exposed so the template only formats numbers the API returned. */
  protected readonly formatEgp = formatEgp;
  protected readonly formatAmount = formatAmount;
  protected readonly formatDateTime = formatDateTime;

  protected readonly data = signal<PagedResponse<OrderListItemDto> | null>(null);
  protected readonly loading = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly page = signal(1);

  protected readonly items = computed<readonly OrderListItemDto[]>(() => this.data()?.items ?? []);
  protected readonly totalPages = computed(() => this.data()?.totalPages ?? 0);

  constructor() {
    if (this.isCustomer()) this.load(1);
  }

  protected goToPage(page: number): void {
    if (page < 1 || page === this.page()) return;
    const last = Math.max(this.totalPages(), 1);
    if (page > last) return;
    this.load(page);
  }

  private load(page: number): void {
    this.loading.set(true);
    this.errorText.set(null);
    this.identity
      .getMyOrders(page, PAGE_SIZE)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.data.set(data);
          this.page.set(data?.page ?? page);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.data.set(null);
          this.loading.set(false);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /** The API's own Arabic explanation, else plain-Arabic guidance with a next step. */
  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
