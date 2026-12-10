import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth';
import { ApiError, apiErrorDetail, toApiError, toUserMessage } from '@shared/data-access';

/**
 * Customer sign-in (`/login`).
 *
 * Signing in is optional — the store also takes guest orders — so the screen
 * says so and always offers a way back to browsing. `AuthService.login`
 * persists the returned token pair itself; this page stores nothing.
 *
 * The API never reveals whether an account is locked: a wrong password and a
 * locked account both answer `401`, so one plain Arabic message covers both,
 * while an unverified phone (`403 PHONE_NOT_VERIFIED`) gets its own line.
 */
@Component({
  selector: 'mp-login-page',
  imports: [RouterLink],
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loginValue = signal('');
  protected readonly password = signal('');
  protected readonly submitting = signal(false);
  protected readonly errorText = signal<string | null>(null);

  constructor() {
    if (this.auth.isAuthenticated()) void this.router.navigateByUrl(this.redirectTarget());
  }

  protected onLoginInput(event: Event): void {
    this.loginValue.set((event.target as HTMLInputElement).value);
    this.errorText.set(null);
  }

  protected onPasswordInput(event: Event): void {
    this.password.set((event.target as HTMLInputElement).value);
    this.errorText.set(null);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    if (this.submitting()) return;

    const login = this.loginValue().trim();
    const password = this.password();
    if (!login || !password) {
      this.errorText.set('لازم تدخّل رقم التليفون (أو اسم المستخدم) وكلمة السر.');
      return;
    }

    this.submitting.set(true);
    this.errorText.set(null);
    this.auth
      .login({ login, password })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.submitting.set(false);
          void this.router.navigateByUrl(this.redirectTarget());
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.errorText.set(this.describeLoginError(error));
        },
      });
  }

  /** `redirectTo` when it is a safe in-app path, otherwise the account screen. */
  private redirectTarget(): string {
    const target = this.route.snapshot.queryParamMap.get('redirectTo');
    return target && target.startsWith('/') ? target : '/account';
  }

  private describeLoginError(error: unknown): string {
    const apiError = toApiError(error);
    if (apiError.status === 401) {
      return 'رقم التليفون أو كلمة السر مش صحيحة. راجعهم وحاول تاني.';
    }
    if (apiError.status === 403 && this.hasCode(apiError, 'PHONE_NOT_VERIFIED')) {
      return 'لازم تأكّد رقم تليفونك الأول قبل الدخول. راجع كود التأكيد اللي وصلك، ولو مش لاقيه كلّم الدعم يجيبلك كود جديد.';
    }
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }

  private hasCode(error: ApiError, code: string): boolean {
    return error.errors.some((entry) => entry.startsWith(code));
  }
}
