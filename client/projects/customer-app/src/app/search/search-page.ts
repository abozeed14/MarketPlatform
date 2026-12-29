import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { ArrowRight, LucideAngularModule, Search, ShoppingBag, X } from 'lucide-angular';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  map,
  of,
  switchMap,
} from 'rxjs';
import { AuthService } from '@shared/auth';
import {
  ApiError,
  CatalogService,
  CartService,
  PricingType,
  SearchSuggestDto,
  SelectionMode,
} from '@shared/data-access';
import {
  CardAddControl,
  GuestPhonePrompt,
  ProductLineSnapshot,
  normalizeAmountText,
  parseAmount,
  provideIcons,
} from '@shared/ui';
import { formatAmount, formatEgp, formatUnitLabel } from '@shared/utils';
import { AddToCartService } from '../cart/add-to-cart.service';
import { RecentSearchesService } from './recent-searches.service';

/** Wait after the last keystroke before asking the server. */
const DEBOUNCE_MS = 250;
/** A query must be at least this many characters before the server runs it. */
const MIN_QUERY_LENGTH = 2;

/**
 * Global search screen (`/search`) — opened from the header's search icon.
 *
 * The input sits on top, autofocused; typing is debounced 250ms and every
 * request is run through `switchMap`, so a stale response can never overwrite a
 * newer one. The instant results come from the slim suggest endpoint; a
 * "see all results" action hands off to the full paged search on `/products`.
 *
 * Rows reuse the card's add/stepper control for fixed products (adding behaves
 * exactly as it does on a card, through the same `AddToCartService`). A weighed
 * row carries its own amount (EGP) input and add button: the shopper types the
 * amount and the product goes straight into the cart as an exact amount line
 * (the same selection rule a card's custom amount uses), so navigating away is
 * no longer needed.
 *
 * Recent searches live in `localStorage` (last 8, client-only) and show while
 * the input is empty.
 */
@Component({
  selector: 'mp-search-page',
  imports: [RouterLink, LucideAngularModule, CardAddControl, GuestPhonePrompt],
  providers: [provideIcons({ Search, X, ArrowRight, ShoppingBag })],
  templateUrl: './search-page.html',
  styleUrl: './search-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchPage {
  private readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly recentSearches = inject(RecentSearchesService);
  protected readonly addToCart = inject(AddToCartService);

  private readonly inputEl = viewChild<ElementRef<HTMLInputElement>>('input');

  /** Raw keystrokes — debounced before they become a search. */
  private readonly typed$ = new Subject<string>();
  /** Every search to run now (debounced typing, recent tap, retry). */
  private readonly search$ = new Subject<string>();

  /** The query currently reflected in the results (after debounce). */
  protected readonly query = signal('');
  protected readonly results = signal<readonly SearchSuggestDto[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  /** True once a long-enough query has been asked for. */
  protected readonly hasSearched = signal(false);
  /** Keyboard-highlighted row (-1 = none). */
  protected readonly activeIndex = signal(-1);

  protected readonly recent = this.recentSearches.recent;
  protected readonly minQueryLength = MIN_QUERY_LENGTH;
  protected readonly weighs = PricingType.Weighed;

  /** The cart's lines per product — drives each row's stepper quantity. */
  protected readonly lines = computed<Record<number, readonly ProductLineSnapshot[]>>(() => {
    const map: Record<number, ProductLineSnapshot[]> = {};
    for (const item of this.cart.cart().items) {
      (map[item.productId] ??= []).push({
        weightKg: item.weightKg,
        quantity: item.quantity,
        selectionMode: item.selectionMode,
        selectionUnitValue: item.selectionUnitValue,
      });
    }
    return map;
  });

  /** The raw amount text the shopper typed per weighed row (product id → text). */
  protected readonly amounts = signal<Record<number, string>>({});
  /** The inline validation message per weighed row (empty when the amount is fine). */
  protected readonly amountHints = signal<Record<number, string>>({});

  /** A short receipt of the amount lines already in the cart, per product. */
  protected readonly weighedLines = computed<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    for (const item of this.cart.cart().items) {
      if (item.selectionMode !== SelectionMode.Amount) continue;
      const total = `${formatAmount(item.selectionUnitValue * item.quantity)} جنيه`;
      map[item.productId] = map[item.productId] ? `${map[item.productId]}، ${total}` : total;
    }
    return map;
  });

  /** The id of the keyboard-highlighted row, for `aria-activedescendant`. */
  protected readonly activeDescendant = computed<string | null>(() => {
    const index = this.activeIndex();
    const items = this.results();
    return index >= 0 && index < items.length ? rowId(items[index].id) : null;
  });

  protected readonly showResults = computed(
    () => this.hasSearched() && !this.loading() && this.error() === null,
  );

  constructor() {
    // Typing → debounce → a single search stream (stale requests are switched away).
    this.typed$
      .pipe(debounceTime(DEBOUNCE_MS), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.search$.next(value));

    this.search$
      .pipe(
        switchMap((value) => {
          const query = value.trim();
          this.query.set(query);
          this.activeIndex.set(-1);

          // Too short (or cleared): a successful empty state, never an error.
          if (query.length < MIN_QUERY_LENGTH) {
            this.results.set([]);
            this.hasSearched.set(false);
            this.error.set(null);
            this.loading.set(false);
            return of<readonly SearchSuggestDto[]>([]);
          }

          this.loading.set(true);
          this.error.set(null);
          return this.catalog.suggestProducts(query).pipe(
            map((items) => items ?? []),
            catchError((error: ApiError) => {
              this.error.set(error?.message || 'معرفناش نعمل البحث دلوقتي. حاول تاني.');
              return of<readonly SearchSuggestDto[]>([]);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((items) => {
        this.loading.set(false);
        this.results.set(items);
        this.hasSearched.set(this.query().length >= MIN_QUERY_LENGTH);
      });

    if (this.auth.role() === 'Customer' || this.cart.guestPhone() !== null) {
      this.cart
        .load()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }

    afterNextRender(() => this.inputEl()?.nativeElement.focus());
  }

  /** Live keystrokes — debounced in the pipeline, not here. */
  protected onInput(event: Event): void {
    this.typed$.next((event.target as HTMLInputElement).value);
  }

  /** Runs a search immediately (recent tap / retry), bypassing the debounce. */
  protected runSearch(term: string): void {
    const input = this.inputEl()?.nativeElement;
    if (input) input.value = term;
    this.search$.next(term);
  }

  protected clear(): void {
    const input = this.inputEl()?.nativeElement;
    if (input) {
      input.value = '';
      input.focus();
    }
    this.search$.next('');
  }

  protected retry(): void {
    this.search$.next(this.query());
  }

  /** Records the current query as a recent search. */
  protected rememberQuery(): void {
    this.recentSearches.add(this.query());
  }

  protected clearRecent(): void {
    this.recentSearches.clear();
  }

  protected openProduct(row: SearchSuggestDto): void {
    this.rememberQuery();
    void this.router.navigate(['/product', row.id]);
  }

  /** The total quantity of the (piece) line for a fixed product. */
  protected pieceQuantity(productId: number): number {
    return (this.lines()[productId] ?? []).reduce((total, line) => total + line.quantity, 0);
  }

  protected onQuantity(productId: number, quantity: number): void {
    this.addToCart.setQuantity(productId, quantity, {
      mode: SelectionMode.Piece,
      unitValue: 1,
    });
  }

  /** The amount currently typed for a weighed row (Latin digits). */
  protected amountFor(productId: number): string {
    return this.amounts()[productId] ?? '';
  }

  /** Live amount keystrokes — digits kept, invalid characters dropped. */
  protected onAmountInput(productId: number, event: Event): void {
    const value = normalizeAmountText((event.target as HTMLInputElement).value);
    this.amounts.update((map) => ({ ...map, [productId]: value }));
    // Editing clears any previous hint so it never lingers on a fixed amount.
    this.amountHints.update((map) => ({ ...map, [productId]: '' }));
  }

  /**
   * Adds a weighed product by the amount the shopper typed: one cart line for
   * that exact EGP amount, using the same selection rule a card uses
   * (mode `Amount`, unit value = the amount). An empty or unusable amount shows
   * a gentle inline hint and adds nothing — never a crash, never a silent add.
   */
  protected addAmount(row: SearchSuggestDto): void {
    if (!row.isAvailable) return;
    const amount = parseAmount(this.amountFor(row.id));
    if (amount === null || amount <= 0) {
      this.amountHints.update((map) => ({ ...map, [row.id]: 'اكتب مبلغ صحيح بالجنيه.' }));
      return;
    }
    this.amountHints.update((map) => ({ ...map, [row.id]: '' }));
    this.addToCart.setQuantity(row.id, this.amountQuantity(row.id, amount) + 1, {
      mode: SelectionMode.Amount,
      unitValue: amount,
    });
  }

  /** The cart's quantity for one exact amount line (`+1` on each add). */
  private amountQuantity(productId: number, amount: number): number {
    return (this.lines()[productId] ?? [])
      .filter(
        (line) =>
          line.selectionMode === SelectionMode.Amount &&
          Math.abs(line.selectionUnitValue - amount) < 0.0001,
      )
      .reduce((total, line) => total + line.quantity, 0);
  }

  protected priceText(row: SearchSuggestDto): string {
    return formatEgp(row.pricePerUnit);
  }

  /** The stepper's chip value for a fixed row, e.g. `٣` (Arabic-Indic digits). */
  protected amountLabel(value: number): string {
    return formatAmount(value);
  }

  protected unitText(row: SearchSuggestDto): string {
    return formatUnitLabel(row.unit);
  }

  protected rowId(id: number): string {
    return rowId(id);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const items = this.results();
    switch (event.key) {
      case 'ArrowDown':
        if (items.length === 0) return;
        event.preventDefault();
        this.activeIndex.update((index) => Math.min(index + 1, items.length - 1));
        break;
      case 'ArrowUp':
        if (items.length === 0) return;
        event.preventDefault();
        this.activeIndex.update((index) => Math.max(index - 1, 0));
        break;
      case 'Enter': {
        event.preventDefault();
        const index = this.activeIndex();
        if (index >= 0 && index < items.length) this.openProduct(items[index]);
        else this.rememberQuery();
        break;
      }
      case 'Escape':
        if (this.query()) this.clear();
        else void this.router.navigate(['/']);
        break;
      default:
        break;
    }
  }
}

function rowId(id: number): string {
  return `search-option-${id}`;
}
