import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { isEgyptianMobile } from '@shared/utils';

/**
 * One-time guest phone prompt.
 *
 * A guest cart is keyed by phone on the API, so before the first add the
 * shopper is asked for theirs once; it is then remembered and they are not
 * asked again. Presentational only — the parent decides what to do with the
 * number it receives.
 */
@Component({
  selector: 'mp-guest-phone-prompt',
  templateUrl: './guest-phone-prompt.html',
  styleUrl: './guest-phone-prompt.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GuestPhonePrompt {
  readonly open = input(false);

  readonly submitted = output<string>();
  readonly dismissed = output<void>();

  protected readonly value = signal('');
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      if (!this.open()) {
        this.value.set('');
        this.error.set(null);
      }
    });
  }

  protected onInput(event: Event): void {
    this.value.set((event.target as HTMLInputElement).value);
    this.error.set(null);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    const phone = this.value().trim();
    if (!isEgyptianMobile(phone)) {
      this.error.set('رقم التليفون مش مظبوط. لازم يكون ١١ رقم وبيبدأ بـ 01، زي 01001234567.');
      return;
    }
    this.submitted.emit(phone);
  }

  protected onDismiss(): void {
    this.dismissed.emit();
  }
}
