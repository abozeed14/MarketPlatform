import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import {
  CircleUserRound,
  ClipboardList,
  House,
  LayoutGrid,
  LucideAngularModule,
  ShoppingCart,
} from 'lucide-angular';
import { filter, map } from 'rxjs';
import { AuthService } from '@shared/auth';
import { CartService } from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount } from '@shared/utils';

/**
 * The persistent bottom navigation (الرئيسية / الأقسام / السلة / طلباتي / حسابي).
 * The cart badge is the live server cart count — nothing here is stored
 * locally. Tracking moved inside "طلباتي"; its tab is gone.
 *
 * "حسابي" is the way into the account area: it points at `/login` for a guest
 * and `/account` once signed in, reading the existing `AuthService` session
 * signal rather than inventing a new auth check.
 */
@Component({
  selector: 'mp-bottom-nav',
  imports: [RouterLink, RouterLinkActive, LucideAngularModule],
  providers: [provideIcons({ House, LayoutGrid, ShoppingCart, ClipboardList, CircleUserRound })],
  templateUrl: './bottom-nav.html',
  styleUrl: './bottom-nav.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BottomNav {
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly itemCount = this.cart.itemCount;
  protected readonly badgeText = computed(() => formatAmount(this.itemCount()));

  /** Where "حسابي" leads: the account when signed in, otherwise the login. */
  protected readonly accountRoute = computed(() => (this.auth.isAuthenticated() ? '/account' : '/login'));

  /**
   * The tab is active on both `/login` and `/account` (and any child route).
   * `routerLinkActive` cannot cover both because the link is dynamic, so the
   * current URL is tracked explicitly.
   */
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly accountActive = computed(() => {
    const path = this.currentUrl().split(/[?#]/)[0];
    return (
      path === '/account' ||
      path.startsWith('/account/') ||
      path === '/login' ||
      path.startsWith('/login/')
    );
  });
}
