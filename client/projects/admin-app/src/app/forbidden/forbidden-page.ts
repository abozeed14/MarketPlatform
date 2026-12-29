import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LucideAngularModule, TriangleAlert } from 'lucide-angular';
import { AuthService } from '@shared/auth';
import { provideIcons } from '@shared/ui';
import { AdminSessionService } from '../core/admin-session.service';

/**
 * Shown by the shared `roleGuard` when a signed-in user has the wrong role —
 * most often a `Customer` token from the store app. It states the rule in
 * Arabic and offers a clean way out: sign in with an admin/staff account.
 */
@Component({
  selector: 'mp-forbidden-page',
  imports: [RouterLink, LucideAngularModule],
  providers: [provideIcons({ TriangleAlert })],
  templateUrl: './forbidden-page.html',
  styleUrl: './forbidden-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForbiddenPage {
  private readonly auth = inject(AuthService);
  private readonly session = inject(AdminSessionService);
  private readonly router = inject(Router);

  protected readonly role = this.auth.role;

  protected signOut(): void {
    this.auth.logout().subscribe(() => {
      this.session.clear();
      void this.router.navigateByUrl('/login');
    });
  }
}
