import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import {
  Bell,
  CircleUserRound,
  ClipboardList,
  LogOut,
  LucideAngularModule,
  Menu,
  Package,
  Settings,
  Truck,
  X,
} from 'lucide-angular';
import { AuthService } from '@shared/auth';
import { provideIcons } from '@shared/ui';
import { AdminSessionService } from '../core/admin-session.service';

/**
 * The authenticated admin layout: a sidebar (brand lockup, nav, signed-in
 * identity, logout) plus a sticky topbar and the routed content.
 *
 * Desktop-first: the sidebar is docked at ≥901px and becomes an off-canvas
 * drawer (opened from the topbar) below that, so the panel stays usable on a
 * phone. Catalog is live; delivery, store settings and notifications are later
 * steps, so their nav entries are disabled "قريبًا" labels — no dead links.
 */
@Component({
  selector: 'mp-admin-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule],
  providers: [
    provideIcons({ Bell, CircleUserRound, ClipboardList, LogOut, Menu, Package, Settings, Truck, X }),
  ],
  templateUrl: './admin-shell.html',
  styleUrl: './admin-shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminShell {
  private readonly auth = inject(AuthService);
  private readonly session = inject(AdminSessionService);
  private readonly router = inject(Router);

  protected readonly navOpen = signal(false);
  protected readonly roleLabel = this.session.roleLabel;
  protected readonly phone = this.session.phone;

  protected toggleNav(): void {
    this.navOpen.update((open) => !open);
  }

  protected closeNav(): void {
    this.navOpen.set(false);
  }

  protected logout(): void {
    this.auth.logout().subscribe(() => {
      this.session.clear();
      void this.router.navigateByUrl('/login');
    });
  }
}
