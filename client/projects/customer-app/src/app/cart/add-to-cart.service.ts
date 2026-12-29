import { Injectable, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { AuthService } from '@shared/auth';
import {
  ApiError,
  CartSelection,
  CartService,
  apiErrorDetail,
  toUserMessage,
} from '@shared/data-access';
import { WeightPricePick } from '@shared/ui';

interface PendingAdd {
  readonly productId: number;
  readonly quantity: number;
  /** How the customer picked the unit: piece, kg weight, or EGP amount. */
  readonly selection: CartSelection;
}

/**
 * Adds products to the server cart from the browse screens.
 *
 * The home/catalog card steppers and the product-details picker all funnel
 * through here, so the "ask a guest for their phone once, then add" rule and
 * the Arabic error copy live in one place. Every call carries the shopper's
 * selection (piece / kg / EGP amount) so the server records how the line was
 * chosen; no amount is ever computed here — every price comes back from the API
 * inside the returned cart.
 */
@Injectable({ providedIn: 'root' })
export class AddToCartService {
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);

  /** True while a guest must supply a phone before the pending add runs. */
  readonly phoneRequested = signal(false);
  readonly error = signal<string | null>(null);

  /**
   * The shopper's in-card weight/price choice per product. Kept here (a
   * singleton) so a card that unmounts and comes back — and the same product
   * on the product-details screen — reopens on the last choice.
   */
  private readonly picksState = signal<Record<number, WeightPricePick>>({});
  readonly picks = this.picksState.asReadonly();

  private pending: PendingAdd | null = null;

  /** The remembered choice for a product, or `undefined` when none was made. */
  pickFor(productId: number): WeightPricePick | undefined {
    return this.picksState()[productId];
  }

  /** Remembers the shopper's choice for a product (mode, pack or amount). */
  setPick(productId: number, pick: WeightPricePick): void {
    this.picksState.update((map) => ({ ...map, [productId]: pick }));
  }

  /**
   * Sets the exact unit count for one product as the customer picked it. The
   * server merges only when the product, mode and unit value all match, so a
   * ½ kg line and a 50 EGP line stay separate lines; a count of zero removes
   * the matching line.
   */
  setQuantity(productId: number, quantity: number, selection: CartSelection): void {
    if (!this.hasIdentity()) {
      this.pending = { productId, quantity, selection };
      this.phoneRequested.set(true);
      return;
    }
    this.run(() => this.cart.setLineQuantity(productId, selection, quantity));
  }

  /** True when the number was accepted; the pending add then runs. */
  submitPhone(phone: string): boolean {
    if (!this.cart.setGuestPhone(phone)) return false;
    this.phoneRequested.set(false);
    const pending = this.pending;
    this.pending = null;
    if (pending) this.setQuantity(pending.productId, pending.quantity, pending.selection);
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
