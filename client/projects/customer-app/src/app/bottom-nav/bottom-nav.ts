import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ClipboardList, House, LayoutGrid, LucideAngularModule, ShoppingCart } from 'lucide-angular';
import { CartService } from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount } from '@shared/utils';

/**
 * The persistent bottom navigation (الرئيسية / الأقسام / السلة / طلباتي).
 * The cart badge is the live server cart count — nothing here is stored
 * locally. Tracking moved inside "طلباتي"; its tab is gone.
 */
@Component({
  selector: 'mp-bottom-nav',
  imports: [
    RouterLink,
    RouterLinkActive,
    LucideAngularModule,
  ],
  providers: [provideIcons({ House, LayoutGrid, ShoppingCart, ClipboardList })],
  templateUrl: './bottom-nav.html',
  styleUrl: './bottom-nav.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BottomNav {
  private readonly cart = inject(CartService);

  protected readonly itemCount = this.cart.itemCount;
  protected readonly badgeText = computed(() => formatAmount(this.itemCount()));
}
