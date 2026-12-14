import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * Sticky cart bar — total and checkout action driven entirely by the parent.
 *
 * The component never computes money: `itemsText` and `totalText` are already
 * formatted by the caller, and when the cart contains weighed products the
 * caller passes the API's `estimateNotice`, which is shown so the total is
 * never presented as final.
 */
@Component({
  selector: 'mp-cart-bar',
  templateUrl: './cart-bar.html',
  styleUrl: './cart-bar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.show]': 'visible()',
    '[attr.aria-hidden]': 'visible() ? null : "true"',
  },
})
export class CartBar {
  /** Whether the bar is shown (the parent decides, e.g. non-empty cart). */
  readonly visible = input(false);
  /** Pre-formatted item count text, e.g. "٣ منتجات". */
  readonly itemsText = input('');
  /** Pre-formatted total text supplied by the parent — never computed here. */
  readonly totalText = input('');
  /** Optional secondary line supplied by the parent. */
  readonly subtitle = input('');
  /** API-provided estimate notice, shown when the cart contains weighed items. */
  readonly estimateNotice = input('');
  readonly checkoutLabel = input('إتمام الطلب');
  readonly disabled = input(false);

  readonly checkout = output<void>();

  /** The estimate notice takes precedence over the optional subtitle. */
  protected readonly noticeText = computed(() => this.estimateNotice() || this.subtitle());
}
