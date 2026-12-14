import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  afterNextRender,
} from '@angular/core';

/** Slide data supplied entirely by the parent — nothing is embedded here. */
export interface HeroSlide {
  readonly id: string | number;
  /** Headline (already localised by the caller). */
  readonly title: string;
  /** Optional supporting line. */
  readonly text?: string;
  /** Only rendered when the API/parent supplies a real image URL. */
  readonly imageUrl?: string;
  /** Optional short feature chips (API/parent-provided strings). */
  readonly features?: readonly string[];
  /** Optional call-to-action label; omit to render the slide without a button. */
  readonly ctaLabel?: string;
  /** Opaque target echoed back through the `cta` output when the button is used. */
  readonly ctaTarget?: string;
  /** Screen-reader label for the slide. */
  readonly ariaLabel?: string;
}

const AUTO_RESUME_MS = 8000;
const SWIPE_THRESHOLD_PX = 42;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Hero carousel — the parent's slides, ~4.5s auto-advance, dots, touch/swipe and
 * keyboard navigation. Purely presentational: slide content comes from inputs,
 * and it emits the chosen slide's call-to-action. Auto-advance holds still while
 * the user hovers or focuses the carousel, while the tab is hidden, and for a
 * quiet period after any interaction; it is disabled entirely when the user
 * prefers reduced motion.
 */
@Component({
  selector: 'mp-hero-carousel',
  templateUrl: './hero-carousel.html',
  styleUrl: './hero-carousel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(keydown)': 'onKeydown($event)',
    '(pointerenter)': 'onPointerEnter($event)',
    '(pointerleave)': 'onPointerLeave($event)',
    '(focusin)': 'onFocusIn()',
    '(focusout)': 'onFocusOut()',
  },
})
export class HeroCarousel {
  readonly slides = input<readonly HeroSlide[]>([]);
  readonly intervalMs = input(4500);
  readonly ariaLabel = input('شرائح العرض الرئيسي');

  readonly cta = output<HeroSlide>();
  readonly indexChange = output<number>();

  protected readonly index = signal(0);
  protected readonly count = computed(() => this.slides().length);

  private readonly host = inject(ElementRef<HTMLElement>);
  private timer: ReturnType<typeof setInterval> | null = null;
  private resumeTimer: ReturnType<typeof setTimeout> | null = null;
  private pointerStartX: number | null = null;
  private reduced = prefersReducedMotion();

  /** Reasons auto-advance is currently held; each is toggled by an interaction. */
  private hoverPaused = false;
  private focusPaused = false;
  private pageHidden = false;

  private readonly onVisibilityChange = (): void => {
    this.pageHidden =
      typeof document !== 'undefined' && document.visibilityState === 'hidden';
    this.syncAuto();
  };

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.stopTimers());

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
      destroyRef.onDestroy(() =>
        document.removeEventListener('visibilitychange', this.onVisibilityChange),
      );
    }

    // Keep the active index valid if the parent swaps in a shorter list.
    effect(() => {
      if (this.count() === 0) {
        this.index.set(0);
      } else if (this.index() >= this.count()) {
        this.index.set(this.count() - 1);
      }
    });

    afterNextRender(() => this.syncAuto());
  }

  protected go(target: number): void {
    const count = this.count();
    if (count === 0) return;
    const next = ((target % count) + count) % count;
    if (next === this.index()) return;
    this.index.set(next);
    this.indexChange.emit(next);
  }

  protected next(): void {
    this.go(this.index() + 1);
  }

  protected previous(): void {
    this.go(this.index() - 1);
  }

  protected selectSlide(target: number): void {
    this.go(target);
    this.pauseAuto();
  }

  protected emitCta(slide: HeroSlide): void {
    this.cta.emit(slide);
  }

  protected onPointerDown(event: PointerEvent): void {
    this.pointerStartX = event.clientX;
    this.pauseAuto();
  }

  protected onPointerUp(event: PointerEvent): void {
    if (this.pointerStartX === null) return;
    const dx = event.clientX - this.pointerStartX;
    this.pointerStartX = null;
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX) return;
    const forward = this.rtl() ? dx < 0 : dx > 0;
    forward ? this.next() : this.previous();
    this.pauseAuto();
  }

  /** Holds the carousel while a mouse hovers it (touch "hover" is ignored). */
  protected onPointerEnter(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    this.hoverPaused = true;
    this.syncAuto();
  }

  protected onPointerLeave(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    this.hoverPaused = false;
    this.syncAuto();
  }

  /** Holds the carousel while any of its controls (or itself) has focus. */
  protected onFocusIn(): void {
    this.focusPaused = true;
    this.syncAuto();
  }

  protected onFocusOut(): void {
    this.focusPaused = false;
    this.syncAuto();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (!this.count()) return;
    const rtl = this.rtl();
    if (event.key === 'ArrowLeft') {
      rtl ? this.next() : this.previous();
    } else if (event.key === 'ArrowRight') {
      rtl ? this.previous() : this.next();
    } else if (event.key === 'Home') {
      this.go(0);
    } else if (event.key === 'End') {
      this.go(this.count() - 1);
    } else {
      return;
    }
    event.preventDefault();
    this.pauseAuto();
  }

  protected trackTransform(): string {
    // RTL: slides lay out right-to-left, so advancing shifts the track right.
    return `translateX(${this.index() * 100}%)`;
  }

  private rtl(): boolean {
    const element: HTMLElement = this.host.nativeElement;
    const direction =
      typeof getComputedStyle === 'function' ? getComputedStyle(element).direction : '';
    // The apps are Arabic RTL by default; only treat an explicit 'ltr' as LTR.
    return direction ? direction === 'rtl' : true;
  }

  private startAuto(): void {
    if (this.reduced || this.count() < 2 || this.timer) return;
    this.timer = setInterval(() => this.go(this.index() + 1), this.intervalMs());
  }

  /** Holds auto-advance, then lets it try to resume after a quiet period. */
  private pauseAuto(): void {
    if (this.reduced) return;
    this.clearTimer();
    this.clearResumeTimer();
    this.resumeTimer = setTimeout(() => {
      this.resumeTimer = null;
      this.syncAuto();
    }, AUTO_RESUME_MS);
  }

  /** Runs auto-advance only when nothing (hover/focus/hidden tab) holds it. */
  private syncAuto(): void {
    if (this.reduced || this.count() < 2) return;
    if (this.hoverPaused || this.focusPaused || this.pageHidden) {
      this.clearTimer();
      return;
    }
    this.startAuto();
  }

  private stopTimers(): void {
    this.clearTimer();
    this.clearResumeTimer();
  }

  private clearTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private clearResumeTimer(): void {
    if (this.resumeTimer) {
      clearTimeout(this.resumeTimer);
      this.resumeTimer = null;
    }
  }
}
