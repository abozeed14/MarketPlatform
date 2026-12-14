import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';
import { CategoryDto } from '@shared/data-access';

let nextMenuId = 0;

/**
 * Header categories control ("كل الأصناف ▾").
 *
 * The category list comes entirely from the parent; nothing is hardcoded. The
 * API category DTO has no icon field, so a single generic icon is used for
 * every row until a real icon is supplied.
 */
@Component({
  selector: 'mp-categories-dropdown',
  templateUrl: './categories-dropdown.html',
  styleUrl: './categories-dropdown.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.open]': 'open()',
    '[class.compact]': 'compact()',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
  },
})
export class CategoriesDropdown {
  readonly categories = input<readonly CategoryDto[]>([]);
  readonly selectedId = input<number | null>(null);
  readonly allLabel = input('كل الأصناف');
  /** Slimmer button (icon hidden on small screens) for the collapsed header. */
  readonly compact = input(false);

  readonly selected = output<CategoryDto | null>();

  protected readonly open = signal(false);
  protected readonly menuId = `mp-categories-menu-${nextMenuId++}`;

  protected readonly buttonLabel = computed(() => {
    const selectedId = this.selectedId();
    if (selectedId === null) return this.allLabel();
    return this.categories().find((category) => category.id === selectedId)?.nameAr ?? this.allLabel();
  });

  private readonly host = inject(ElementRef<HTMLElement>);

  protected toggle(): void {
    this.open.update((value) => !value);
  }

  protected close(): void {
    this.open.set(false);
  }

  protected choose(category: CategoryDto | null): void {
    this.open.set(false);
    this.selected.emit(category);
  }

  protected onDocumentPointerDown(event: Event): void {
    if (!this.open()) return;
    const target = event.target as Node | null;
    if (target && this.host.nativeElement.contains(target)) return;
    this.close();
  }
}
