import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { CategoryDto, CatalogService } from '@shared/data-access';
import { CategoriesDropdown } from '@shared/ui';

/** Scroll offset (px) after which the sticky bar switches to its slim form. */
const SLIM_AFTER_PX = 72;

/**
 * Customer app header: store name, categories dropdown (one button), a search
 * icon that reveals the search field, and the cart button, with the slim
 * sticky form on scroll — reproducing the approved prototype's `.topbar`.
 *
 * Categories come from `CatalogService` (the real API); nothing is hardcoded.
 * The component owns only its own UI state (search open, slim) and emits the
 * user's intent — it never navigates or fetches products itself.
 */
@Component({
  selector: 'mp-customer-header',
  imports: [RouterLink, CategoriesDropdown],
  templateUrl: './customer-header.html',
  styleUrl: './customer-header.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerHeader {
  readonly selectedCategoryId = input<number | null>(null);

  readonly categorySelected = output<CategoryDto | null>();
  readonly searchSubmitted = output<string>();

  private readonly catalog = inject(CatalogService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly categories = this.catalog.categories;
  protected readonly slim = signal(false);
  protected readonly searchOpen = signal(false);

  private readonly onScroll = (): void => {
    this.slim.set(window.scrollY > SLIM_AFTER_PX);
  };

  constructor() {
    // Warm the category cache once; a failure is non-fatal (the dropdown is
    // simply empty and the rest of the header keeps working).
    this.catalog
      .loadCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });

    afterNextRender(() => {
      window.addEventListener('scroll', this.onScroll, { passive: true });
      this.onScroll();
    });
    this.destroyRef.onDestroy(() => window.removeEventListener('scroll', this.onScroll));
  }

  protected toggleSearch(): void {
    this.searchOpen.update((value) => !value);
  }

  protected onSearchSubmit(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const term = (form.querySelector('input')?.value ?? '').trim();
    if (!term) return;
    this.searchSubmitted.emit(term);
    this.searchOpen.set(false);
    form.reset();
  }
}
