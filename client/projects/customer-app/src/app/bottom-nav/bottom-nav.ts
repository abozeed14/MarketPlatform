import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import {
  CircleUserRound,
  House,
  LayoutGrid,
  LucideAngularModule,
  ShoppingCart,
} from 'lucide-angular';
import { filter, map } from 'rxjs';
import { CartService } from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount } from '@shared/utils';

/**
 * The persistent bottom navigation (الرئيسية / الأقسام / السلة / حسابي).
 * The cart badge is the live server cart count — nothing here is stored
 * locally.
 *
 * "حسابي" is the single way into the account area for everyone. The account
 * page branches internally: a signed-in customer sees their profile and orders;
 * a guest sees the login card and the phone-only tracking. Orders live inside
 * the account page now, so there is no separate "طلباتي" tab.
 */
@Component({
  selector: 'mp-bottom-nav',
  imports: [RouterLink, RouterLinkActive, LucideAngularModule],
  providers: [provideIcons({ House, LayoutGrid, ShoppingCart, CircleUserRound })],
  templateUrl: './bottom-nav.html',
  styleUrl: './bottom-nav.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BottomNav {
  private readonly cart = inject(CartService);
  private readonly router = inject(Router);

  protected readonly itemCount = this.cart.itemCount;
  protected readonly badgeText = computed(() => formatAmount(this.itemCount()));

  /**
   * The tab is active on `/account` and on `/login` (signing in is part of the
   * account section). `routerLinkActive` cannot cover both because the two are
   * separate routes, so the current URL is tracked explicitly.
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
