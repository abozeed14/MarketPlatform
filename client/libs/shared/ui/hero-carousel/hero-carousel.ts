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
 * Hero carousel — up to three slides, ~4.5s auto-advance, dots, touch/swipe and
 * keyboard navigation. Purely presentational: slide content comes from inputs,
 * and it emits the chosen slide's call-to-action. Auto-advance pauses while the
 * user interacts (and for good after the last interaction) and is disabled when
 * the user prefers reduced motion.
 */
@Component({
  selector: 'mp-hero-carousel',
  templateUrl: './hero-carousel.html',
  styleUrl: './hero-carousel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(keydown)': 'onKeydown($event)',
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

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopTimers());

    // Keep the active index valid if the parent swaps in a shorter list.
    effect(() => {
      if (this.count() === 0) {
        this.index.set(0);
      } else if (this.index() >= this.count()) {
        this.index.set(this.count() - 1);
      }
    });

    afterNextRender(() => this.startAuto());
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
    if (this.reduced || this.count() < 2) return;
    this.timer = setInterval(() => this.go(this.index() + 1), this.intervalMs());
  }

  private pauseAuto(): void {
    if (this.reduced) return;
    this.clearTimer();
    this.clearResumeTimer();
    this.resumeTimer = setTimeout(() => this.startAuto(), AUTO_RESUME_MS);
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
