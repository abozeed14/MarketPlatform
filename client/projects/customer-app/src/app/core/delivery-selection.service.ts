import { Injectable, signal } from '@angular/core';

/**
 * The one delivery selection shared by the cart and the checkout.
 *
 * The cart and the checkout used to each own a private zone/address signal, so
 * the customer had to pick twice — and could reach the checkout with nothing
 * selected. This single root-provided store travels with the customer for the
 * session: whatever the cart chooses arrives preselected in the checkout, and a
 * change made in the checkout is still there when they go back to the cart.
 *
 * A delivery zone (the guest-style picker, or a registered customer with no
 * saved address) and a saved address (a registered customer) are the same
 * choice in two shapes, so setting one clears the other — never both at once.
 * Passing `null` only clears that one shape.
 */
@Injectable({ providedIn: 'root' })
export class DeliverySelectionService {
  /** The chosen delivery zone id, or `null` when none is chosen. */
  readonly zoneId = signal<number | null>(null);

  /** The chosen saved-address id (registered customers), or `null`. */
  readonly addressId = signal<number | null>(null);

  /** Chooses a zone; a real zone clears the saved-address pick. */
  setZone(zoneId: number | null): void {
    this.zoneId.set(zoneId);
    if (zoneId !== null) this.addressId.set(null);
  }

  /** Chooses a saved address; a real address clears the zone pick. */
  setAddress(addressId: number | null): void {
    this.addressId.set(addressId);
    if (addressId !== null) this.zoneId.set(null);
  }
}
