import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Bike, Clock, LucideAngularModule, MapPin } from 'lucide-angular';
import { provideIcons } from '@shared/ui';

/**
 * Delivery section frame (`/delivery`) — the tab switch between delivery zones,
 * slot templates/instances and couriers, all rendered inside the admin shell.
 *
 * The brief allows zones to live either at `/delivery/zones` or as a tab inside
 * `/delivery`; tabs keep a single "التوصيل" nav entry and let staff move
 * between the three delivery screens without leaving the section.
 */
@Component({
  selector: 'mp-delivery-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule],
  providers: [provideIcons({ Bike, Clock, MapPin })],
  templateUrl: './delivery-shell.html',
  styleUrl: './delivery-shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeliveryShell {}
