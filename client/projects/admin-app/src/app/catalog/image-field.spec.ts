import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { APP_ENVIRONMENT } from '@shared/data-access';
import { ImageField } from './image-field';

describe('ImageField', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ImageField],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: APP_ENVIRONMENT,
          useValue: { production: false, apiBaseUrl: 'https://api.test' },
        },
      ],
    }).compileComponents();
  });

  it('defaults to the upload option and previews a current image', () => {
    const fixture = TestBed.createComponent(ImageField);
    fixture.componentRef.setInput('imageUrl', 'https://cdn.test/products/a.webp');
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('input[type="file"]')).toBeTruthy();
    expect(host.querySelector('input[type="url"]')).toBeNull();

    const img = host.querySelector<HTMLImageElement>('.img-preview img');
    expect(img?.getAttribute('src')).toBe('https://cdn.test/products/a.webp');
  });

  it('switches to the URL option and follows the pasted value live', () => {
    const fixture = TestBed.createComponent(ImageField);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    const buttons = host.querySelectorAll<HTMLButtonElement>('.img-mode button');
    buttons[1].click();
    fixture.detectChanges();

    const input = host.querySelector<HTMLInputElement>('input[type="url"]');
    expect(input).toBeTruthy();

    input!.value = 'https://cdn.test/products/pasted.webp';
    input!.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.componentInstance.imageUrl()).toBe('https://cdn.test/products/pasted.webp');
    const img = host.querySelector<HTMLImageElement>('.img-preview img');
    expect(img?.getAttribute('src')).toBe('https://cdn.test/products/pasted.webp');
  });

  it('clears the image when the remove button is used', () => {
    const fixture = TestBed.createComponent(ImageField);
    fixture.componentRef.setInput('imageUrl', 'https://cdn.test/products/a.webp');
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    host.querySelector<HTMLButtonElement>('.img-remove')!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.imageUrl()).toBe('');
    expect(host.querySelector('.img-preview img')).toBeNull();
  });
});
