import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { CategoryDto } from '@shared/data-access';
import { CustomerHeader } from './header/customer-header';
import { BottomNav } from './bottom-nav/bottom-nav';

/**
 * Customer app shell: the persistent browse header plus the routed screen.
 * It maps header intent onto the catalog route (category / search), keeping the
 * header itself free of navigation logic.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, CustomerHeader, BottomNav],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** Mirrors `?category` so the dropdown shows the active category's name. */
  protected readonly selectedCategoryId = signal<number | null>(null);

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.syncSelectedCategory());
    this.syncSelectedCategory();
  }

  protected onCategorySelected(category: CategoryDto | null): void {
    void this.router.navigate(['/products'], {
      queryParams: { category: category?.id ?? null },
    });
  }

  protected onSearch(term: string): void {
    void this.router.navigate(['/products'], { queryParams: { search: term } });
  }

  private syncSelectedCategory(): void {
    const raw = this.router.parseUrl(this.router.url).queryParams['category'];
    const id = raw != null ? Number(raw) : Number.NaN;
    this.selectedCategoryId.set(Number.isFinite(id) ? id : null);
  }
}
