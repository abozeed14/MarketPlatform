import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { Check, ChevronDown, LucideAngularModule } from 'lucide-angular';
import { provideIcons } from '../lucide-icons';

/** One row in the dropdown; `value` mirrors a native `<option value>`. */
export interface SelectOption {
  readonly value: string;
  readonly label: string;
}

/** `field` = a full-width form control; `chip` = a compact filter pill. */
export type SelectVariant = 'field' | 'chip';

/** Distance kept between the trigger and its menu, and from the viewport edge. */
const MENU_GAP = 6;
const MENU_EDGE = 8;
/** Below this much room under the trigger, the menu flips above it. */
const MENU_MIN_SPACE = 180;

let nextId = 0;

/**
 * The app's one styled dropdown — replaces every native `<select>` and every
 * hand-rolled menu so there is a single implementation to keep in sync.
 *
 * Presentation only: it owns "open or not" and nothing else. The parent passes
 * the options and the current value, exactly like a native `<select>`'s
 * `<option>` list and `selected`, and receives the chosen value on
 * `(valueChange)` — the same string a native `<option value>` would hand back,
 * so existing handlers and validation are untouched.
 *
 * Two shapes share one behaviour: `field` is a full-width form control that
 * matches the shared `.field` inputs; `chip` is a compact pill that sits as a
 * peer of the catalog filter chips (`emphasis` fills it with the brand orange
 * when the filter is active).
 *
 * The menu is drawn `position: fixed`, positioned from the trigger's viewport
 * rect, so it is never clipped by an ancestor's `overflow` — the catalog chip
 * row scrolls horizontally and the address sheet scrolls vertically, and the
 * menu must escape both.
 */
@Component({
  selector: 'mp-select',
  imports: [LucideAngularModule],
  providers: [provideIcons({ Check, ChevronDown })],
  templateUrl: './select-control.html',
  styleUrl: './select-control.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.variant-field]': "variant() === 'field'",
    '[class.variant-chip]': "variant() === 'chip'",
    '[class.is-open]': 'isOpen()',
    '[class.is-emphasised]': 'emphasis()',
    '[class.is-invalid]': 'invalid()',
  },
})
export class SelectControl {
  readonly options = input<readonly SelectOption[]>([]);
  /** The current value (compared as a string); `''` shows the placeholder. */
  readonly value = input<string | number>('');
  readonly variant = input<SelectVariant>('field');
  /** Chip variant only: fills with the brand orange (an active filter). */
  readonly emphasis = input(false);
  /** Marks the trigger with the danger border (a failed validation). */
  readonly invalid = input(false);
  readonly disabled = input(false);
  /** Shown on the trigger until an option matches the current value. */
  readonly placeholder = input('اختر');
  /** Arabic accessible name for the trigger and the list. */
  readonly ariaLabel = input('');
  /** DOM id for the trigger, so a `<label for>` targets it and it can be focused. */
  readonly controlId = input('');

  readonly valueChange = output<string>();

  protected readonly isOpen = signal(false);
  /** Inline position/size for the fixed menu (computed from the trigger rect). */
  protected readonly menuStyle = signal<Record<string, string>>({});
  /** The option the keyboard is on, so arrow keys resume from it. */
  private readonly highlighted = signal(0);
  protected readonly listboxId = `mp-select-list-${nextId++}`;

  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly optionRefs = viewChildren<ElementRef<HTMLButtonElement>>('option');
  private readonly injector = inject(Injector);

  /**
   * The current value as a string, so a numeric value (a zone id, say) still
   * matches the string options and the selected row is marked.
   */
  protected readonly currentValue = computed(() => String(this.value()));

  /** The trigger label: the matching option's, else the placeholder. */
  protected readonly selectedLabel = computed(
    () =>
      this.options().find((option) => option.value === this.currentValue())?.label ??
      this.placeholder(),
  );

  /** True while no option matches the value, so the label is drawn muted. */
  protected readonly isPlaceholder = computed(
    () => !this.options().some((option) => option.value === this.currentValue()),
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.removeListeners());
  }

  protected toggle(): void {
    if (this.disabled()) return;
    if (this.isOpen()) this.close(true);
    else this.open();
  }

  protected close(refocusTrigger = false): void {
    if (!this.isOpen()) return;
    this.isOpen.set(false);
    this.removeListeners();
    if (refocusTrigger) this.trigger()?.nativeElement.focus();
  }

  /** Applies a choice, closes, and returns focus to the trigger. */
  protected choose(value: string): void {
    this.close(true);
    if (value === this.currentValue()) return;
    this.valueChange.emit(value);
  }

  protected onTriggerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!this.isOpen()) {
      this.open();
      return;
    }
    this.moveFocus(event.key === 'ArrowDown' ? 1 : -1);
  }

  protected onListKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.moveFocus(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.moveFocus(-1);
        break;
      case 'Home':
        event.preventDefault();
        this.focusOption(0);
        break;
      case 'End':
        event.preventDefault();
        this.focusOption(this.options().length - 1);
        break;
      case 'Escape':
        event.preventDefault();
        this.close(true);
        break;
      case 'Tab':
        // Let focus leave naturally; just drop the menu.
        this.close(false);
        break;
    }
  }

  private open(): void {
    this.positionMenu();
    this.isOpen.set(true);
    this.addListeners();
    // Move the keyboard onto the current choice once the menu is in the DOM.
    afterNextRender(
      () => {
        const index = this.options().findIndex((option) => option.value === this.currentValue());
        this.focusOption(index < 0 ? 0 : index);
      },
      { injector: this.injector },
    );
  }

  private moveFocus(delta: number): void {
    const count = this.options().length;
    if (!count) return;
    this.focusOption(((this.highlighted() + delta) % count + count) % count);
  }

  private focusOption(index: number): void {
    const refs = this.optionRefs();
    if (!refs.length) return;
    const bounded = Math.max(0, Math.min(index, refs.length - 1));
    this.highlighted.set(bounded);
    const element = refs[bounded]?.nativeElement;
    element?.focus();
    element?.scrollIntoView?.({ block: 'nearest' });
  }

  /**
   * Places the fixed menu just under the trigger, aligned to the inline start
   * (the right edge in this RTL app) and clamped inside the viewport; flips
   * above the trigger and caps its height when there is more room up there.
   */
  private positionMenu(): void {
    const trigger = this.trigger()?.nativeElement;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    const preferred = this.variant() === 'chip' ? Math.max(208, rect.width) : rect.width;
    const width = Math.min(Math.max(preferred, 160), viewportWidth - MENU_EDGE * 2);

    const roomBelow = viewportHeight - rect.bottom - MENU_GAP - MENU_EDGE;
    const roomAbove = rect.top - MENU_GAP - MENU_EDGE;
    const flipUp = roomBelow < MENU_MIN_SPACE && roomAbove > roomBelow;

    const isRtl = getComputedStyle(trigger).direction === 'rtl';
    const naturalStart = isRtl ? rect.right - width : rect.left;
    const start = Math.min(
      Math.max(MENU_EDGE, naturalStart),
      Math.max(MENU_EDGE, viewportWidth - width - MENU_EDGE),
    );

    const style: Record<string, string> = {
      width: `${width}px`,
      left: `${start}px`,
      'max-height': `${Math.max(120, flipUp ? roomAbove : roomBelow)}px`,
    };
    if (flipUp) style['bottom'] = `${viewportHeight - rect.top + MENU_GAP}px`;
    else style['top'] = `${rect.bottom + MENU_GAP}px`;

    this.menuStyle.set(style);
  }

  private readonly reposition = (): void => this.positionMenu();

  private addListeners(): void {
    window.addEventListener('scroll', this.reposition, true);
    window.addEventListener('resize', this.reposition);
  }

  private removeListeners(): void {
    window.removeEventListener('scroll', this.reposition, true);
    window.removeEventListener('resize', this.reposition);
  }
}
