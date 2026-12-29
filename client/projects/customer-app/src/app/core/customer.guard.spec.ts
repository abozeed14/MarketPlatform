import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { UrlTree, provideRouter } from '@angular/router';
import { TokenService } from '@shared/auth';
import { APP_ENVIRONMENT } from '@shared/data-access';
import { customerGuard } from './customer.guard';

/** A JWT-shaped token whose payload carries the documented `sub`/`role` claims. */
function accessToken(role: 'Customer' | 'Admin' | 'Staff'): string {
  return `x.${btoa(JSON.stringify({ sub: 7, role }))}.y`;
}

/** Runs the guard as the router would, for `/account`. */
function runGuard(allowGuest: boolean): boolean | UrlTree {
  return TestBed.runInInjectionContext(() =>
    customerGuard(allowGuest)({} as never, { url: '/account' } as never),
  ) as boolean | UrlTree;
}

describe('customerGuard', () => {
  let tokens: TokenService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: APP_ENVIRONMENT,
          useValue: { production: false, apiBaseUrl: 'http://localhost:5000' },
        },
      ],
    });

    tokens = TestBed.inject(TokenService);
    tokens.clear();
  });

  afterEach(() => tokens.clear());

  it('lets a Customer through', () => {
    tokens.setTokens(accessToken('Customer'), 'refresh');
    expect(runGuard(false)).toBe(true);
  });

  it('clears a non-customer session and redirects to the login with a reason', () => {
    tokens.setTokens(accessToken('Admin'), 'refresh');

    const result = runGuard(false);

    expect(tokens.hasSession()).toBe(false);
    expect((result as UrlTree).toString()).toBe('/login?reason=wrong-role');
  });

  it('sends an anonymous visitor to the login, remembering where they were', () => {
    const result = runGuard(false);

    expect((result as UrlTree).toString()).toContain('/login');
    expect((result as UrlTree).toString()).toContain('redirectTo');
  });

  it('lets an anonymous guest through when guests are allowed (tracking route)', () => {
    expect(runGuard(true)).toBe(true);
  });

  it('still refuses a non-customer token when guests are allowed', () => {
    tokens.setTokens(accessToken('Staff'), 'refresh');

    const result = runGuard(true);

    expect(tokens.hasSession()).toBe(false);
    expect((result as UrlTree).toString()).toBe('/login?reason=wrong-role');
  });
});
