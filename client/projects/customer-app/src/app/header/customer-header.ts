import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule, ShoppingCart } from 'lucide-angular';
import { CartService } from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount } from '@shared/utils';

/**
 * Customer app header: a single row that never changes shape — the logo lockup
 * (mark + store name "ماركت الاقصي") on one side and the cart button (with the
 * live server badge) on the other.
 *
 * Search and the categories dropdown were removed from the header entirely;
 * categories now live on their own page (see the bottom nav). With one row
 * there is nothing to morph, so scrolling shows zero header change.
 */
@Component({
  selector: 'mp-customer-header',
  imports: [RouterLink, LucideAngularModule],
  providers: [provideIcons({ ShoppingCart })],
  templateUrl: './customer-header.html',
  styleUrl: './customer-header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerHeader {
  private readonly cart = inject(CartService);

  /** Live server cart count — nothing is stored locally. */
  protected readonly itemCount = this.cart.itemCount;
  protected readonly badgeText = computed(() => formatAmount(this.itemCount()));
}
