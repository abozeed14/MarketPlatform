import { Injectable, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { AuthService } from '@shared/auth';
import { ApiError, CartService, apiErrorDetail, toUserMessage } from '@shared/data-access';

interface PendingAdd {
  readonly productId: number;
  readonly quantity: number;
  readonly weightKg: number | null;
}

/**
 * Adds products to the server cart from the browse screens.
 *
 * The home/catalog card steppers and the product-details picker all funnel
 * through here, so the "ask a guest for their phone once, then add" rule and
 * the Arabic error copy live in one place. No amount is ever computed here —
 * every price comes back from the API inside the returned cart.
 */
@Injectable({ providedIn: 'root' })
export class AddToCartService {
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);

  /** True while a guest must supply a phone before the pending add runs. */
  readonly phoneRequested = signal(false);
  readonly error = signal<string | null>(null);

  private pending: PendingAdd | null = null;

  /** Sets the desired quantity for one product (0 or less removes its line). */
  setQuantity(productId: number, quantity: number, weightKg: number | null): void {
    if (!this.hasIdentity()) {
      this.pending = { productId, quantity, weightKg };
      this.phoneRequested.set(true);
      return;
    }
    this.run(() => this.cart.setProductQuantity(productId, quantity, weightKg));
  }

  /** Remembers a pack choice and, when a line already exists, re-points it. */
  chooseWeight(productId: number, weightKg: number): void {
    this.cart.chooseWeight(productId, weightKg);
    const quantity = this.cart.quantitiesByProduct()[productId] ?? 0;
    if (quantity > 0) this.run(() => this.cart.setProductQuantity(productId, quantity, weightKg));
  }

  /** True when the number was accepted; the pending add then runs. */
  submitPhone(phone: string): boolean {
    if (!this.cart.setGuestPhone(phone)) return false;
    this.phoneRequested.set(false);
    const pending = this.pending;
    this.pending = null;
    if (pending) this.setQuantity(pending.productId, pending.quantity, pending.weightKg);
    return true;
  }

  dismissPhone(): void {
    this.pending = null;
    this.phoneRequested.set(false);
  }

  /** The cart needs a token (registered customer) or a remembered phone. */
  private hasIdentity(): boolean {
    return this.auth.role() === 'Customer' || this.cart.guestPhone() !== null;
  }

  private run(request: () => Observable<unknown>): void {
    request().subscribe({
      next: () => this.error.set(null),
      error: (error: unknown) => this.error.set(this.describe(error)),
    });
  }

  /** Prefers the API's own Arabic explanation, then a generic next step. */
  private describe(error: unknown): string {
    const apiError = error as ApiError;
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
