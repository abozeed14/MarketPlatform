import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth';
import { ApiError, CartSelection, CartService, CatalogService, PricingType, ProductDto } from '@shared/data-access';
import {
  GuestPhonePrompt,
  QuantityStepper,
  WeightPricePick,
  WeightPricePicker,
  defaultPick,
  pickSelection,
  pickWeightKg,
  provideIcons,
} from '@shared/ui';
import { formatEgp, formatPricePerUnit, formatUnitLabel } from '@shared/utils';
import { ChevronRight, LucideAngularModule, ShoppingBag } from 'lucide-angular';
import { AddToCartService } from '../cart/add-to-cart.service';

/**
 * Product details (`/product/:id`) — full product info plus the same weight/
 * price control as the cards, in its larger presentation, and the same stepper
 * behaviour. Adding runs against the real server cart (keyed by the customer's
 * token or a remembered guest phone), so the quantity comes from the cart; the
 * chosen weight or amount is remembered by `AddToCartService`. The price shown
 * for weighed products is the API's, clearly labelled as an estimate.
 */
@Component({
  selector: 'mp-product-details-page',
  imports: [
    RouterLink,
    QuantityStepper,
    WeightPricePicker,
    GuestPhonePrompt,
    LucideAngularModule,
  ],
  providers: [provideIcons({ ChevronRight, ShoppingBag })],
  templateUrl: './product-details-page.html',
  styleUrl: './product-details-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductDetailsPage {
  private readonly catalog = inject(CatalogService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  protected readonly addToCart = inject(AddToCartService);

  protected readonly product = signal<ProductDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  /** Exposed so the template labels the product's numeric unit in Arabic. */
  protected readonly formatUnitLabel = formatUnitLabel;

  protected readonly isWeighed = computed(
    () => this.product()?.pricingType === PricingType.Weighed,
  );

  /** The persisted choice for this product, or null before the shopper touched it. */
  protected readonly pick = computed<WeightPricePick | null>(() => {
    const product = this.product();
    return product ? this.addToCart.pickFor(product.id) ?? null : null;
  });

  /** The weight the current choice resolves to (a preset pack or a custom amount). */
  protected readonly selectedWeightKg = computed<number | null>(() => {
    const product = this.product();
    if (!product) return null;
    return pickWeightKg(product, this.pick() ?? defaultPick(product));
  });

  /** The selection the current choice writes to the cart; `null` when unusable. */
  protected readonly currentSelection = computed<CartSelection | null>(() => {
    const product = this.product();
    if (!product) return null;
    return pickSelection(product, this.pick() ?? defaultPick(product));
  });

  /** The cart's quantity for the line matching the current selection. */
  protected readonly quantity = computed(() => {
    const product = this.product();
    const selection = this.currentSelection();
    if (!product || selection === null) return 0;
    return this.cart
      .cart()
      .items.filter(
        (item) =>
          item.productId === product.id &&
          item.selectionMode === selection.mode &&
          Math.abs(item.selectionUnitValue - selection.unitValue) < 0.0001,
      )
      .reduce((total, item) => total + item.quantity, 0);
  });

  protected readonly canAdjust = computed(
    () => !this.isWeighed() || this.selectedWeightKg() !== null,
  );

  protected readonly priceText = computed(() => {
    const product = this.product();
    if (!product) return '';
    const value = product.discountedPrice ?? product.pricePerUnit;
    return product.pricingType === PricingType.Weighed
      ? formatPricePerUnit(value, product.unit)
      : formatEgp(value);
  });

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = Number(params.get('id'));
      if (!Number.isFinite(id) || id <= 0) {
        this.loading.set(false);
        this.product.set(null);
        this.error.set('المنتج المطلوب مش موجود.');
        return;
      }
      this.load(id);
    });

    if (this.auth.role() === 'Customer' || this.cart.guestPhone() !== null) {
      this.cart
        .load()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  /** Remembers the weight/price choice; the picker itself is the display. */
  protected onPickChange(pick: WeightPricePick): void {
    const product = this.product();
    if (product) this.addToCart.setPick(product.id, pick);
  }

  protected onQuantity(quantity: number): void {
    const product = this.product();
    const selection = this.currentSelection();
    if (!product || selection === null) return;
    this.addToCart.setQuantity(product.id, quantity, selection);
  }

  private load(id: number): void {
    this.loading.set(true);
    this.error.set(null);
    this.product.set(null);

    this.catalog
      .getProduct(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (product) => {
          this.product.set(product);
          this.loading.set(false);
        },
        error: (error: ApiError) => {
          this.error.set(error?.message || 'معرفناش نحمّل المنتج. حاول تاني.');
          this.loading.set(false);
        },
      });
  }
}
