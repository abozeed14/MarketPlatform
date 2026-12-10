import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { CartService } from '@shared/data-access';
import { formatAmount } from '@shared/utils';

/**
 * The persistent bottom navigation reproduced from the approved prototype
 * (الرئيسية / السلة / تتبع الطلب / طلباتي). The cart badge is the live server
 * cart count — nothing here is stored locally.
 */
@Component({
  selector: 'mp-bottom-nav',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './bottom-nav.html',
  styleUrl: './bottom-nav.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BottomNav {
  private readonly cart = inject(CartService);

  protected readonly itemCount = this.cart.itemCount;
  protected readonly badgeText = computed(() => formatAmount(this.itemCount()));
}
