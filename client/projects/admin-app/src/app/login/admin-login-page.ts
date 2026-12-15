import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '@shared/auth';
import { ApiError, apiErrorDetail, toApiError, toUserMessage } from '@shared/data-access';
import { AdminSessionService } from '../core/admin-session.service';

/**
 * Admin sign-in (`/login`). Same identity flow as the customer app
 * (`POST /api/v1/identity/login`), but the screen is for staff only and the
 * destination after a successful login is the orders list.
 *
 * The role check is not done here: `AuthService.login` stores whatever token
 * the API returns, and the shared `roleGuard` on the shell decides whether the
 * session may enter — a `Customer` token is refused and sent to `/forbidden`
 * with a clear Arabic message. The phone entered here is remembered for the
 * shell's identity line only when the resulting role is `Admin`/`Staff`.
 */
@Component({
  selector: 'mp-admin-login-page',
  templateUrl: './admin-login-page.html',
  styleUrl: './admin-login-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminLoginPage {
  private readonly auth = inject(AuthService);
  private readonly session = inject(AdminSessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly phone = signal('');
  protected readonly password = signal('');
  protected readonly submitting = signal(false);
  protected readonly errorText = signal<string | null>(null);

  constructor() {
    if (this.auth.isAuthenticated() && this.auth.hasAnyRole(['Admin', 'Staff'])) {
      void this.router.navigateByUrl(this.redirectTarget());
    }
  }

  protected onPhoneInput(event: Event): void {
    this.phone.set((event.target as HTMLInputElement).value);
    this.errorText.set(null);
  }

  protected onPasswordInput(event: Event): void {
    this.password.set((event.target as HTMLInputElement).value);
    this.errorText.set(null);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    if (this.submitting()) return;

    const phone = this.phone().trim();
    const password = this.password();
    if (!phone || !password) {
      this.errorText.set('لازم تدخّل رقم التليفون وكلمة السر.');
      return;
    }

    this.submitting.set(true);
    this.errorText.set(null);
    this.auth
      .login({ login: phone, password })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.submitting.set(false);
          if (this.auth.hasAnyRole(['Admin', 'Staff'])) this.session.setLoginPhone(phone);
          void this.router.navigateByUrl(this.redirectTarget());
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.errorText.set(this.describeLoginError(error));
        },
      });
  }

  /** `redirectTo` when it is a safe in-app path, otherwise the orders list. */
  private redirectTarget(): string {
    const target = this.route.snapshot.queryParamMap.get('redirectTo');
    return target && target.startsWith('/') ? target : '/orders';
  }

  private describeLoginError(error: unknown): string {
    const apiError = toApiError(error);
    if (apiError.status === 401) {
      return 'رقم التليفون أو كلمة السر مش صحيحة. راجعهم وحاول تاني.';
    }
    if (apiError.status === 403 && this.hasCode(apiError, 'PHONE_NOT_VERIFIED')) {
      return 'الحساب ده حساب عميل ورقمه لسه مش متأكد. لوحة التحكم للمسؤولين والموظفين بس.';
    }
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }

  private hasCode(error: ApiError, code: string): boolean {
    return error.errors.some((entry) => entry.startsWith(code));
  }
}
