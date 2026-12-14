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

/** How long the header takes to settle between its two heights (see the SCSS). */
const SLIM_ANIM_MS = 260;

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

  /**
   * True only while the header is moving between its two heights. The closing
   * form is clipped during that window so none of its content can spill over
   * the page underneath; once the bar has settled the clip is dropped again so
   * the categories menu can escape the header.
   */
  protected readonly animating = signal(false);
  private animTimer?: ReturnType<typeof setTimeout>;

  private readonly onScroll = (): void => {
    const next = window.scrollY > SLIM_AFTER_PX;
    if (next === this.slim()) return;
    this.slim.set(next);
    this.animating.set(true);
    clearTimeout(this.animTimer);
    this.animTimer = setTimeout(() => this.animating.set(false), SLIM_ANIM_MS);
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
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('scroll', this.onScroll);
      clearTimeout(this.animTimer);
    });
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
