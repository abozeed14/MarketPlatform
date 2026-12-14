import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Check, LucideAngularModule } from 'lucide-angular';
import { provideIcons } from '@shared/ui';

/**
 * Order success (`/checkout/success`).
 *
 * Reads the order number and phone the checkout handed over as query params —
 * both are needed for tracking, so nothing is shown without them. No data is
 * invented: the order number is the API's, passed through.
 */
@Component({
  selector: 'mp-order-success-page',
  imports: [RouterLink, LucideAngularModule],
  providers: [provideIcons({ Check })],
  templateUrl: './order-success-page.html',
  styleUrl: './order-success-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderSuccessPage {
  private readonly route = inject(ActivatedRoute);

  protected readonly orderNumber = this.route.snapshot.queryParamMap.get('order') ?? '';
  protected readonly phone = this.route.snapshot.queryParamMap.get('phone') ?? '';

  protected readonly hasOrder = this.orderNumber.length > 0 && this.phone.length > 0;
}
