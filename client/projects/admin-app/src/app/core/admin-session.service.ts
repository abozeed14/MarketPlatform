import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from '@shared/auth';
import { UserRole } from '@shared/data-access';

/** Arabic label for the role carried by the access token (documented claim). */
const ROLE_LABEL: Record<UserRole, string> = {
  Admin: 'مسؤول',
  Staff: 'موظف',
  Customer: 'عميل',
};

const PHONE_KEY = 'mp.admin_login_phone';

/**
 * The signed-in admin's display identity for the shell.
 *
 * The token carries only `sub` and `role`, and there is **no documented
 * endpoint** returning an admin's name/phone (`§1.13 /identity/me` is
 * Customer-only). So the role comes from the documented claim, and the phone
 * is the one the admin typed on the login screen — kept for the tab session
 * only (sessionStorage), never fetched or hardcoded. Cleared on logout.
 */
@Injectable({ providedIn: 'root' })
export class AdminSessionService {
  private readonly auth = inject(AuthService);
  private readonly phoneState = signal<string | null>(readStoredPhone());

  /** The phone entered at login, or `null` when it is unknown. */
  readonly phone = this.phoneState.asReadonly();

  /** Arabic role label from the token, e.g. `مسؤول` / `موظف`. */
  readonly roleLabel = computed(() => {
    const role = this.auth.role();
    return role ? ROLE_LABEL[role] : '';
  });

  setLoginPhone(phone: string): void {
    this.phoneState.set(phone);
    writeStoredPhone(phone);
  }

  clear(): void {
    this.phoneState.set(null);
    writeStoredPhone(null);
  }
}

function storage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    // Storage can throw in private modes / embedded webviews.
    return null;
  }
}

function readStoredPhone(): string | null {
  return storage()?.getItem(PHONE_KEY) ?? null;
}

function writeStoredPhone(value: string | null): void {
  try {
    if (value === null) storage()?.removeItem(PHONE_KEY);
    else storage()?.setItem(PHONE_KEY, value);
  } catch {
    // Ignore quota/availability failures; the in-memory signal still updates.
  }
}
