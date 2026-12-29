import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Eye, EyeOff, LucideAngularModule } from 'lucide-angular';
import { AuthService } from '@shared/auth';
import { apiErrorDetail, toApiError, toUserMessage } from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { WRONG_ROLE_REASON } from '../core/customer.guard';

/** Password floor the API enforces; mirrored here so the hint is honest. */
const MIN_PASSWORD_LENGTH = 8;

/** Shown when the credentials belong to an admin/staff account, not a customer. */
const ADMIN_ACCOUNT_MESSAGE =
  'الحساب ده حساب إدارة — استخدم لوحة التحكم. سجّل دخول بحساب عميل من هنا.';

type Step = 'phone' | 'password' | 'register';

/**
 * Customer sign-in (`/login`) — phone-first, no OTP, no username.
 *
 * One screen, one starting field. The phone number is checked first
 * (`POST /identity/check-phone`) and the screen branches:
 * the number exists → password only (`POST /identity/login`);
 * a new number → optional name + password, registered and signed in in the
 * same request (`POST /identity/register`, tokens come back at once).
 *
 * The shared login endpoint also accepts Admin/Staff, so the client refuses a
 * non-customer session here and drops its tokens — the customer app never keeps
 * one. `AuthService` persists the pair; this page stores nothing itself.
 */
@Component({
  selector: 'mp-login-page',
  imports: [RouterLink, LucideAngularModule],
  providers: [provideIcons({ Eye, EyeOff })],
  templateUrl: './login-page.html',
  styleUrl: './login-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly step = signal<Step>('phone');
  protected readonly phone = signal('');
  protected readonly password = signal('');
  protected readonly name = signal('');
  protected readonly showPassword = signal(false);
  protected readonly submitting = signal(false);
  protected readonly errorText = signal<string | null>(null);

  /** A standing explanation (e.g. the previous session was not a customer's). */
  protected readonly notice = signal<string | null>(null);

  constructor() {
    if (this.route.snapshot.queryParamMap.get('reason') === WRONG_ROLE_REASON) {
      this.notice.set(ADMIN_ACCOUNT_MESSAGE);
    }

    // The account page's "registered number" prompt sends the phone along, so
    // the field is already filled when the customer lands here.
    const prefilledPhone = this.route.snapshot.queryParamMap.get('phone');
    if (prefilledPhone) this.phone.set(prefilledPhone);

    if (!this.auth.isAuthenticated()) return;

    if (this.auth.role() === 'Customer') {
      void this.router.navigateByUrl(this.redirectTarget());
      return;
    }

    // A non-customer token reached the customer app; drop it and explain.
    this.auth.clearSession();
    this.notice.set(ADMIN_ACCOUNT_MESSAGE);
  }

  protected onPhoneInput(event: Event): void {
    this.phone.set((event.target as HTMLInputElement).value);
    this.errorText.set(null);
  }

  protected onPasswordInput(event: Event): void {
    this.password.set((event.target as HTMLInputElement).value);
    this.errorText.set(null);
  }

  protected onNameInput(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
    this.errorText.set(null);
  }

  protected togglePassword(): void {
    this.showPassword.update((shown) => !shown);
  }

  /** "Back" from step 2 to the phone step, so the number can be changed. */
  protected onBack(): void {
    this.step.set('phone');
    this.password.set('');
    this.name.set('');
    this.showPassword.set(false);
    this.errorText.set(null);
  }

  /** Step 1 — phone only. */
  protected onPhoneSubmit(event: Event): void {
    event.preventDefault();
    if (this.submitting()) return;

    const phone = this.phone().trim();
    if (!phone) {
      this.errorText.set('لازم تدخّل رقم التليفون عشان نكمّل.');
      return;
    }

    this.submitting.set(true);
    this.errorText.set(null);
    this.auth
      .checkPhone(phone)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.submitting.set(false);
          this.errorText.set(null);
          this.step.set(result.exists ? 'password' : 'register');
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /** Step 2a — the number exists: password only. */
  protected onLoginSubmit(event: Event): void {
    event.preventDefault();
    if (this.submitting()) return;

    const password = this.password();
    if (!password) {
      this.errorText.set('اكتب كلمة السر عشان نكمّل.');
      return;
    }

    this.submitting.set(true);
    this.errorText.set(null);
    this.auth
      .login({ login: this.phone().trim(), password })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.finish(),
        error: (error: unknown) => {
          this.submitting.set(false);
          this.errorText.set(this.describeLoginError(error));
        },
      });
  }

  /** Step 2b — a new number: optional name + password, registered in one go. */
  protected onRegisterSubmit(event: Event): void {
    event.preventDefault();
    if (this.submitting()) return;

    const password = this.password();
    if (password.length < MIN_PASSWORD_LENGTH) {
      this.errorText.set(`كلمة السر لازم ${MIN_PASSWORD_LENGTH} حروف على الأقل.`);
      return;
    }

    const name = this.name().trim();
    this.submitting.set(true);
    this.errorText.set(null);
    this.auth
      .register({ phone: this.phone().trim(), password, name: name || null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.finish(),
        error: (error: unknown) => {
          this.submitting.set(false);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /** A signed-in session must be a customer's; otherwise it is dropped. */
  private finish(): void {
    this.submitting.set(false);
    if (this.auth.role() !== 'Customer') {
      this.auth.clearSession();
      this.errorText.set(ADMIN_ACCOUNT_MESSAGE);
      return;
    }
    void this.router.navigateByUrl(this.redirectTarget());
  }

  /** `redirectTo` when it is a safe in-app path, otherwise the account screen. */
  private redirectTarget(): string {
    const target = this.route.snapshot.queryParamMap.get('redirectTo');
    return target && target.startsWith('/') ? target : '/account';
  }

  private describeLoginError(error: unknown): string {
    const apiError = toApiError(error);
    if (apiError.status === 401) {
      return 'كلمة السر مش صحيحة. راجعها وحاول تاني، أو ارجع لتغيير الرقم.';
    }
    return this.describe(error);
  }

  /** The API's own Arabic explanation, else plain-Arabic guidance. */
  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
