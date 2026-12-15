import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, of, tap } from 'rxjs';
import { normalizePhone } from '@shared/utils';
import { ApiService } from '../api/api.service';
import { ApiError } from '../api/api-error';
import { CartDto, CartItemDto, CartItemRequest, UpdateCartItemRequest } from '../models';

const CART_BASE = '/api/v1/cart';

/** Where the guest's phone is remembered so the cart survives a reload. */
const GUEST_PHONE_KEY = 'mp.guest_phone';

const EMPTY_CART: CartDto = {
  items: [],
  estimatedTotal: 0,
  containsWeighedItems: false,
  estimateNotice: null,
};

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readStoredPhone(): string | null {
  try {
    return storage()?.getItem(GUEST_PHONE_KEY) ?? null;
  } catch {
    return null;
  }
}

function writeStoredPhone(value: string | null): void {
  try {
    if (value === null) storage()?.removeItem(GUEST_PHONE_KEY);
    else storage()?.setItem(GUEST_PHONE_KEY, value);
  } catch {
    // Ignore quota/availability failures; the in-memory state still updates.
  }
}

/**
 * The server cart (`/api/v1/cart`).
 *
 * The API keys a cart either by the signed-in customer (from the token) or, for
 * a guest, by `?phone`. This service therefore sends the remembered guest phone
 * when it has one and omits it otherwise — a signed-in customer's token always
 * wins server-side. Nothing here computes money: every total is the API's.
 *
 * `error` holds the raw `ApiError`; screens render it with `toUserMessage`.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly api = inject(ApiService);

  private readonly cartState = signal<CartDto>(EMPTY_CART);
  private readonly guestPhoneState = signal<string | null>(readStoredPhone());
  private readonly loadingState = signal(false);
  private readonly errorState = signal<ApiError | null>(null);

  readonly cart = this.cartState.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();

  /** Normalized `+20…` guest phone, or `null` when none is remembered. */
  readonly guestPhone = this.guestPhoneState.asReadonly();

  readonly isEmpty = computed(() => this.cartState().items.length === 0);

  readonly itemCount = computed(() =>
    this.cartState().items.reduce((total, item) => total + item.quantity, 0),
  );

  readonly hasWeighedItems = computed(() => this.cartState().containsWeighedItems);

  /** The API's own estimate notice; empty when the cart has no weighed item. */
  readonly estimateNotice = computed(() => this.cartState().estimateNotice ?? '');

  /**
   * Quantity per product, summed over the product's lines. Drives the browse
   * cards, which show one stepper per product.
   */
  readonly quantitiesByProduct = computed<Record<number, number>>(() => {
    const map: Record<number, number> = {};
    for (const item of this.cartState().items) {
      map[item.productId] = (map[item.productId] ?? 0) + item.quantity;
    }
    return map;
  });

  /** The pack weight chosen per weighed product, taken from the cart's lines. */
  readonly weightsByProduct = computed<Record<number, number>>(() => {
    const map: Record<number, number> = {};
    for (const item of this.cartState().items) {
      if (item.weightKg !== null) map[item.productId] = item.weightKg;
    }
    return map;
  });

  private readonly draftWeights = signal<Record<number, number>>({});

  /**
   * The pack weight to show per weighed product: the shopper's latest pick on
   * a card, otherwise the weight the cart already holds for that product.
   */
  readonly displayWeights = computed<Record<number, number>>(() => ({
    ...this.draftWeights(),
    ...this.weightsByProduct(),
  }));

  /**
   * Remembers the guest phone in its normalized form so the same cart is found
   * again after a reload. Returns `false` for an unusable number.
   */
  setGuestPhone(value: string): boolean {
    const normalized = normalizePhone(value);
    if (!normalized) return false;
    this.guestPhoneState.set(normalized);
    writeStoredPhone(normalized);
    return true;
  }

  /** Drops the remembered guest phone (used once the customer signs in). */
  forgetGuestPhone(): void {
    this.guestPhoneState.set(null);
    writeStoredPhone(null);
  }

  load(): Observable<CartDto> {
    return this.track(this.api.get<CartDto>(CART_BASE, { params: { phone: this.guestPhoneState() } }));
  }

  addItem(request: CartItemRequest): Observable<CartDto> {
    return this.track(
      this.api.post<CartDto>(`${CART_BASE}/items`, request, {
        params: { phone: this.guestPhoneState() },
      }),
    );
  }

  /**
   * Changes one line. `weightKg` is sent back explicitly (omitting it would
   * still keep the weight, but sending it keeps the intent obvious), and
   * `itemNote` is always echoed because omitting it clears the note.
   */
  updateItem(itemId: number, request: UpdateCartItemRequest): Observable<CartDto> {
    return this.track(
      this.api.put<CartDto>(`${CART_BASE}/items/${itemId}`, request, {
        params: { phone: this.guestPhoneState() },
      }),
    );
  }

  removeItem(itemId: number): Observable<CartDto> {
    return this.track(
      this.api.delete<CartDto>(`${CART_BASE}/items/${itemId}`, {
        params: { phone: this.guestPhoneState() },
      }),
    );
  }

  clear(): Observable<CartDto> {
    return this.track(
      this.api.delete<CartDto>(CART_BASE, { params: { phone: this.guestPhoneState() } }),
    );
  }

  /** Empties the local view without a request (after an order is placed). */
  reset(): void {
    this.cartState.set(EMPTY_CART);
    this.errorState.set(null);
  }

  /**
   * Sets the desired quantity for one product — what the browse cards and the
   * product-details picker need.
   *
   * `POST /cart/items` appends a line and **never merges** (see the endpoint
   * reference, §3.2), so this looks for the product's existing line and updates
   * or removes it; only a product with no line yet is added. The cart should be
   * loaded first so the existing lines are visible.
   */
  setProductQuantity(
    productId: number,
    quantity: number,
    weightKg: number | null = null,
  ): Observable<CartDto> {
    const line = this.cartState().items.find((item) => item.productId === productId) ?? null;

    if (quantity <= 0) return line ? this.removeItem(line.id) : of(this.cartState());

    if (line) {
      // The note is echoed: omitting it would clear it server-side.
      return this.updateItem(line.id, { quantity, weightKg, itemNote: line.itemNote });
    }
    return this.addItem({ productId, quantity, weightKg });
  }

  /** Remembers the pack the shopper picked on a card, before any line exists. */
  chooseWeight(productId: number, weightKg: number): void {
    this.draftWeights.update((map) => ({ ...map, [productId]: weightKg }));
  }

  /**
   * Adds a weighed line at an exact weight — what the custom-amount control
   * needs. `POST /cart/items` appends a line and never merges (endpoint
   * reference §3.2), so a line already holding that exact weight has its
   * quantity incremented instead; any other weight becomes its own line (a
   * preset and a custom amount for the same product stay independent).
   */
  addWeighedLine(productId: number, weightKg: number, quantity = 1): Observable<CartDto> {
    const line =
      this.cartState().items.find(
        (item) =>
          item.productId === productId &&
          item.weightKg !== null &&
          Math.abs(item.weightKg - weightKg) < 0.0001,
      ) ?? null;

    if (line) {
      // The note is echoed: omitting it would clear it server-side.
      return this.updateItem(line.id, {
        quantity: line.quantity + quantity,
        weightKg: line.weightKg,
        itemNote: line.itemNote,
      });
    }
    return this.addItem({ productId, quantity, weightKg });
  }

  private track(request: Observable<CartDto>): Observable<CartDto> {
    this.loadingState.set(true);
    this.errorState.set(null);
    return request.pipe(
      tap({
        next: (cart) => {
          this.cartState.set(cart ?? EMPTY_CART);
          this.loadingState.set(false);
        },
        error: (error: ApiError) => {
          this.errorState.set(error);
          this.loadingState.set(false);
        },
      }),
    );
  }
}
