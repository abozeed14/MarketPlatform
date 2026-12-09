import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  ApiError,
  CatalogService,
  PricingType,
  ProductDto,
  ProductWeightOptionDto,
} from '@shared/data-access';
import { QuantityStepper } from '@shared/ui';
import { formatEgp, formatPackLabel, formatPricePerUnit } from '@shared/utils';

/**
 * Product details (`/product/:id`) — full product info plus the weighed
 * weight-pack picker and the same stepper behaviour as the cards. Quantity /
 * weight remain local UI state (this phase builds no cart) and the price shown
 * for weighed products is always the API's estimate, clearly labelled.
 */
@Component({
  selector: 'mp-product-details-page',
  imports: [RouterLink, QuantityStepper],
  templateUrl: './product-details-page.html',
  styleUrl: './product-details-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductDetailsPage {
  private readonly catalog = inject(CatalogService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly product = signal<ProductDto | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly quantity = signal(0);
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
    return product.pricingType === PricingType.Weighed
      ? formatPricePerUnit(product.pricePerUnit, product.unit)
      : formatEgp(product.pricePerUnit);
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
  }

  protected weightLabel(weightKg: number): string {
    return formatPackLabel(weightKg);
  }

  protected estimatedPrice(option: ProductWeightOptionDto): string {
    return formatEgp(option.estimatedPrice);
  }

  protected selectWeight(weightKg: number): void {
    this.selectedWeight.set(weightKg);
  }

  private load(id: number): void {
    this.loading.set(true);
    this.error.set(null);
    this.product.set(null);
    this.quantity.set(0);
    this.selectedWeight.set(null);

    this.catalog
      .getProduct(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (product) => {
          this.product.set(product);
          const options = (product?.weightOptions ?? []).filter((option) => option.isActive);
          if (product?.pricingType === PricingType.Weighed && options.length) {
            this.selectedWeight.set(options[0].weightKg);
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
