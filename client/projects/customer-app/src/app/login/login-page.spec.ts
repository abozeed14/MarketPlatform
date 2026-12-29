import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TokenService } from '@shared/auth';
import { APP_ENVIRONMENT } from '@shared/data-access';
import { LoginPage } from './login-page';

const BASE = 'http://localhost:5000/api/v1/identity';

/** A minimal destination so a successful auth redirect resolves in tests. */
@Component({ selector: 'mp-test-stub', template: '' })
class StubComponent {}

/** A JWT-shaped token whose payload carries the documented `sub`/`role` claims. */
function accessToken(role: 'Customer' | 'Admin' | 'Staff'): string {
  return `x.${btoa(JSON.stringify({ sub: 7, role }))}.y`;
}

function envelope(data: unknown): Record<string, unknown> {
  return { success: true, message: 'تمام', data, errors: null, traceId: 't1' };
}

function typeInto(fixture: ComponentFixture<LoginPage>, selector: string, value: string): void {
  const input = fixture.nativeElement.querySelector(selector) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function submit(fixture: ComponentFixture<LoginPage>): void {
  const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
  form.dispatchEvent(new Event('submit'));
}

function text(fixture: ComponentFixture<LoginPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('LoginPage (phone-first)', () => {
  let fixture: ComponentFixture<LoginPage>;
  let http: HttpTestingController;
  let tokens: TokenService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideRouter([
          { path: 'account', component: StubComponent },
          { path: 'checkout', component: StubComponent },
          { path: '**', component: StubComponent },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: APP_ENVIRONMENT,
          useValue: { production: false, apiBaseUrl: 'http://localhost:5000' },
        },
      ],
    }).compileComponents();

    TestBed.inject(TokenService).clear();
    http = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(TokenService);
    fixture = TestBed.createComponent(LoginPage);
    await fixture.whenStable();
  });

  afterEach(() => {
    tokens.clear();
    http.verify();
  });

  it('starts on the phone step with only a phone field', () => {
    expect(fixture.nativeElement.querySelector('#lPhone')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('input[autocomplete="tel"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#lPass')).toBeNull();
    expect(fixture.nativeElement.querySelector('#rName')).toBeNull();
  });

  it('checks the phone and shows the password step when it exists', async () => {
    typeInto(fixture, '#lPhone', '01000000001');
    submit(fixture);

    const request = http.expectOne(`${BASE}/check-phone`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ phone: '01000000001' });
    request.flush(envelope({ exists: true }));

    fixture.detectChanges();
    await fixture.whenStable();

    const password = fixture.nativeElement.querySelector('#lPass') as HTMLInputElement;
    expect(password).not.toBeNull();
    expect(password.getAttribute('autocomplete')).toBe('current-password');
    expect(fixture.nativeElement.querySelector('#rName')).toBeNull();
    expect(text(fixture)).toContain('أهلًا بيك تاني');
    expect(text(fixture)).toContain('نسيت كلمة المرور؟ كلمنا');
  });

  it('shows the register step (optional name) when the number is new', async () => {
    typeInto(fixture, '#lPhone', '01000000002');
    submit(fixture);
    http.expectOne(`${BASE}/check-phone`).flush(envelope({ exists: false }));

    fixture.detectChanges();
    await fixture.whenStable();

    const name = fixture.nativeElement.querySelector('#rName') as HTMLInputElement;
    const password = fixture.nativeElement.querySelector('#rPass') as HTMLInputElement;
    expect(name).not.toBeNull();
    expect(name.getAttribute('autocomplete')).toBe('name');
    expect(password.getAttribute('autocomplete')).toBe('new-password');
  });

  it('registers a new number with an optional name and stores the tokens', async () => {
    typeInto(fixture, '#lPhone', '01000000003');
    submit(fixture);
    http.expectOne(`${BASE}/check-phone`).flush(envelope({ exists: false }));
    fixture.detectChanges();
    await fixture.whenStable();

    typeInto(fixture, '#rName', 'أحمد');
    typeInto(fixture, '#rPass', 'secret123');
    submit(fixture);

    const request = http.expectOne(`${BASE}/register`);
    expect(request.request.body).toEqual({
      phone: '01000000003',
      password: 'secret123',
      name: 'أحمد',
    });
    request.flush(
      envelope({
        accessToken: accessToken('Customer'),
        refreshToken: 'refresh-1',
        expiresInSeconds: 3600,
      }),
    );

    fixture.detectChanges();
    await fixture.whenStable();
    expect(tokens.hasSession()).toBe(true);
    expect(tokens.role()).toBe('Customer');
  });

  it('sends no name when it is left blank', async () => {
    typeInto(fixture, '#lPhone', '01000000004');
    submit(fixture);
    http.expectOne(`${BASE}/check-phone`).flush(envelope({ exists: false }));
    fixture.detectChanges();
    await fixture.whenStable();

    typeInto(fixture, '#rPass', 'secret123');
    submit(fixture);

    const request = http.expectOne(`${BASE}/register`);
    expect(request.request.body).toEqual({
      phone: '01000000004',
      password: 'secret123',
      name: null,
    });
  });

  it('rejects a password shorter than eight characters before calling the API', async () => {
    typeInto(fixture, '#lPhone', '01000000005');
    submit(fixture);
    http.expectOne(`${BASE}/check-phone`).flush(envelope({ exists: false }));
    fixture.detectChanges();
    await fixture.whenStable();

    typeInto(fixture, '#rPass', 'short');
    submit(fixture);
    fixture.detectChanges();

    http.expectNone(`${BASE}/register`);
    expect(text(fixture)).toContain('8 حروف');
  });

  it('shows a password error when the credentials are wrong', async () => {
    typeInto(fixture, '#lPhone', '01000000006');
    submit(fixture);
    http.expectOne(`${BASE}/check-phone`).flush(envelope({ exists: true }));
    fixture.detectChanges();
    await fixture.whenStable();

    typeInto(fixture, '#lPass', 'wrongpass');
    submit(fixture);
    http
      .expectOne(`${BASE}/login`)
      .flush({ success: false, message: 'بيانات الدخول مش صحيحة' }, { status: 401, statusText: 'Unauthorized' });

    fixture.detectChanges();
    await fixture.whenStable();
    expect(text(fixture)).toContain('كلمة السر مش صحيحة');
  });

  it('refuses admin credentials: drops the tokens and explains', async () => {
    typeInto(fixture, '#lPhone', '01000000007');
    submit(fixture);
    http.expectOne(`${BASE}/check-phone`).flush(envelope({ exists: true }));
    fixture.detectChanges();
    await fixture.whenStable();

    typeInto(fixture, '#lPass', 'adminpass');
    submit(fixture);
    http.expectOne(`${BASE}/login`).flush(
      envelope({
        accessToken: accessToken('Admin'),
        refreshToken: 'refresh-admin',
        expiresInSeconds: 3600,
      }),
    );

    fixture.detectChanges();
    await fixture.whenStable();
    expect(tokens.hasSession()).toBe(false);
    expect(text(fixture)).toContain('حساب إدارة');
    expect(text(fixture)).toContain('لوحة التحكم');
  });

  it('returns to the phone step from the password step', async () => {
    typeInto(fixture, '#lPhone', '01000000008');
    submit(fixture);
    http.expectOne(`${BASE}/check-phone`).flush(envelope({ exists: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('#lPass')).not.toBeNull();

    const back = fixture.nativeElement.querySelector('.back') as HTMLButtonElement;
    back.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('#lPhone')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#lPass')).toBeNull();
  });

  it('does not call the API when the phone field is empty', async () => {
    submit(fixture);
    fixture.detectChanges();
    http.expectNone(`${BASE}/check-phone`);
    expect((fixture.nativeElement.querySelector('.err') as HTMLElement)?.textContent).toContain(
      'رقم التليفون',
    );
  });
});
