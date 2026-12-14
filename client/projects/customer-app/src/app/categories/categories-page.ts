import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { ArrowLeft, LayoutGrid, LucideAngularModule, Store } from 'lucide-angular';
import { ApiError, CatalogService } from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount } from '@shared/utils';

/**
 * Categories (`/categories`) — the browse-by-category entry point that replaced
 * the header dropdown. A compact intro card sits above a grid of category
 * cards; each card shows the category image (or a clean placeholder when the
 * API has none), the name, how many **active** products it holds
 * (`productCount` from the API) and an explicit "تسوق القسم" affordance.
 * Tapping any part of a card opens the existing catalog route filtered by that
 * category (`/products?category=<id>`), so there is no second catalog screen.
 */
@Component({
  selector: 'mp-categories-page',
  imports: [LucideAngularModule],
  providers: [provideIcons({ LayoutGrid, ArrowLeft, Store })],
  templateUrl: './categories-page.html',
  styleUrl: './categories-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoriesPage {
  private readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly categories = this.catalog.categories;
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.catalog
      .loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loading.set(false),
        error: (error: ApiError) => {
          this.error.set(error?.message || 'معرفناش نحمّل الأقسام دلوقتي. حاول تاني.');
          this.loading.set(false);
        },
      });
  }

  protected openCategory(id: number): void {
    void this.router.navigate(['/products'], { queryParams: { category: id } });
  }

  /** `productCount` copy with Arabic pluralisation (`0 / 1 / 2 / 3–10 / 11+`). */
  protected countLabel(count: number): string {
    const n = Math.max(0, Math.trunc(count));
    if (n === 0) return 'لا توجد منتجات بعد';
    if (n === 1) return 'منتج واحد';
    if (n === 2) return 'منتجان';
    if (n <= 10) return `${formatAmount(n)} منتجات`;
    if (n <= 99) return `${formatAmount(n)} منتجًا`;
    return `${formatAmount(n)} منتج`;
  }

  /** Intro chip copy — the real category count with Arabic pluralisation. */
  protected categoriesLabel(count: number): string {
    const n = Math.max(0, Math.trunc(count));
    if (n === 0) return 'لا توجد أقسام بعد';
    if (n === 1) return 'قسم رئيسي واحد';
    if (n === 2) return 'قسمان رئيسيان';
    if (n <= 10) return `${formatAmount(n)} أقسام رئيسية`;
    if (n <= 99) return `${formatAmount(n)} قسمًا رئيسيًا`;
    return `${formatAmount(n)} قسم رئيسي`;
  }
}
