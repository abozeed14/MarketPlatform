import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { ChevronLeft, LucideAngularModule, Store } from 'lucide-angular';
import { ApiError, CatalogService } from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount } from '@shared/utils';

/**
 * Categories (`/categories`) — the browse-by-category entry point that replaced
 * the header dropdown. A compact title row (page title + a live «N قسمًا» chip)
 * sits above a grid of image-first cards; the card *is* its photo: the image
 * fills it, the name sits on a soft dark gradient at the bottom and a small chip
 * in the corner carries the category's **active** product count (correct Arabic
 * pluralisation). A category without an image keeps a clean neutral placeholder.
 * The whole card is tappable — the small orange Lucide arrow is its only
 * affordance accent — and opens the existing catalog route filtered by that
 * category (`/products?category=<id>`), so there is no second catalog screen.
 */
@Component({
  selector: 'mp-categories-page',
  imports: [LucideAngularModule],
  providers: [provideIcons({ Store, ChevronLeft })],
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

  /** `productCount` chip copy with Arabic pluralisation (`0 / 1 / 2 / 3–10 / 11+`). */
  protected countLabel(count: number): string {
    const n = Math.max(0, Math.trunc(count));
    if (n === 0) return 'لا منتجات';
    if (n === 1) return 'منتج واحد';
    if (n === 2) return 'منتجان';
    if (n <= 10) return `${formatAmount(n)} منتجات`;
    if (n <= 99) return `${formatAmount(n)} منتجًا`;
    return `${formatAmount(n)} منتج`;
  }

  /** Compact title-row chip — the real category count with Arabic pluralisation. */
  protected categoriesLabel(count: number): string {
    const n = Math.max(0, Math.trunc(count));
    if (n === 0) return 'لا أقسام';
    if (n === 1) return 'قسم واحد';
    if (n === 2) return 'قسمان';
    if (n <= 10) return `${formatAmount(n)} أقسام`;
    if (n <= 99) return `${formatAmount(n)} قسمًا`;
    return `${formatAmount(n)} قسم`;
  }
}
