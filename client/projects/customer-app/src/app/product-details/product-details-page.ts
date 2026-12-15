import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '@shared/auth';
import {
  ApiError,
  CatalogService,
  CartService,
  PricingType,
  ProductDto,
  ProductWeightOptionDto,
} from '@shared/data-access';
import {
  CustomAmountSheet,
  CustomAmountSelection,
  GuestPhonePrompt,
  QuantityStepper,
  provideIcons,
} from '@shared/ui';
import { formatEgp, formatPackLabel, formatPricePerUnit } from '@shared/utils';
import { ChevronRight, LucideAngularModule, ShoppingBag } from 'lucide-angular';
import { AddToCartService } from '../cart/add-to-cart.service';

/**
 * Product details (`/product/:id`) — full product info plus the weighed
 * weight-pack picker and the same stepper behaviour as the cards. Adding runs
 * against the real server cart (keyed by the customer's token or a remembered
 * guest phone), so the quantity comes from the cart; the chosen pack is kept
 * locally until an add. The price shown for weighed products is always the
 * API's estimate, clearly labelled.
 */
@Component({
  selector: 'mp-product-details-page',
  imports: [
    RouterLink,
    QuantityStepper,
    CustomAmountSheet,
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
  /** The cart's quantity for this product — the stepper's server truth. */
  protected readonly quantity = computed(
    () => this.cart.quantitiesByProduct()[this.product()?.id ?? 0] ?? 0,
  );
  protected readonly selectedWeight = signal<number | null>(null);

  protected readonly isWeighed = computed(
    () => this.product()?.pricingType === PricingType.Weighed,
  );

  protected readonly activeWeights = computed<ProductWeightOptionDto[]>(() =>
    (this.product()?.weightOptions ?? []).filter((option) => option.isActive),
  );

  protected readonly canAdjust = computed(
    () => !this.isWeighed() || this.selectedWeight() !== null,
  );

  protected readonly priceText = computed(() => {
    const product = this.product();
    if (!product) return '';
    const value = product.discountedPrice ?? product.pricePerUnit;
    return product.pricingType === PricingType.Weighed
      ? formatPricePerUnit(value, product.unit)
      : formatEgp(value);
  });

  /** Whether the custom-amount control is open for this product. */
  protected readonly customAmountOpen = signal(false);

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

  protected weightLabel(weightKg: number): string {
    return formatPackLabel(weightKg);
  }

  protected estimatedPrice(option: ProductWeightOptionDto): string {
    return formatEgp(option.estimatedPrice);
  }

  protected selectWeight(weightKg: number): void {
    this.selectedWeight.set(weightKg);
    const product = this.product();
    if (product) this.addToCart.chooseWeight(product.id, weightKg);
  }

  protected onQuantity(quantity: number): void {
    const product = this.product();
    if (!product) return;
    this.addToCart.setQuantity(product.id, quantity, this.isWeighed() ? this.selectedWeight() : null);
  }

  /** Opens the custom-amount control for this weighed product. */
  protected openCustomAmount(): void {
    this.customAmountOpen.set(true);
  }

  protected closeCustomAmount(): void {
    this.customAmountOpen.set(false);
  }

  /** Adds the chosen weight as its own cart line, then closes the control. */
  protected onCustomAdded(selection: CustomAmountSelection): void {
    this.addToCart.addWeighedLine(selection.productId, selection.weightKg);
    this.customAmountOpen.set(false);
  }

  private load(id: number): void {
    this.loading.set(true);
    this.error.set(null);
    this.product.set(null);
    this.selectedWeight.set(null);

    this.catalog
      .getProduct(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (product) => {
          this.product.set(product);
          const options = (product?.weightOptions ?? []).filter((option) => option.isActive);
          if (product?.pricingType === PricingType.Weighed && options.length) {
            const fromCart = this.cart.displayWeights()[product.id];
            this.selectedWeight.set(fromCart ?? options[0].weightKg);
          }
          this.loading.set(false);
        },
        error: (error: ApiError) => {
          this.error.set(error?.message || 'معرفناش نحمّل المنتج. حاول تاني.');
          this.loading.set(false);
        },
      });
  }
}
