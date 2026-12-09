import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TokenService } from '../../auth/token.service';
import { apiInterceptor } from './api.interceptor';
import { APP_ENVIRONMENT } from './app-environment';

const API = 'http://localhost:5000';

describe('apiInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let tokens: TokenService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        { provide: APP_ENVIRONMENT, useValue: { production: false, apiBaseUrl: API } },
      ],
    });

    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(TokenService);
  });

  afterEach(() => {
    tokens.clear();
    backend.verify();
  });

  it('adds an X-Correlation-Id header to API requests', () => {
    http.get(`${API}/api/v1/catalog/products`).subscribe();

    const request = backend.expectOne(`${API}/api/v1/catalog/products`);
    expect(request.request.headers.has('X-Correlation-Id')).toBe(true);
    request.flush({ success: true, message: 'تمام', data: { items: [] } });
  });

  it('attaches the bearer token to a protected request when a session exists', () => {
    tokens.setTokens('access-token', 'refresh-token');

    http.get(`${API}/api/v1/cart`).subscribe();

    const request = backend.expectOne(`${API}/api/v1/cart`);
    expect(request.request.headers.get('Authorization')).toBe('Bearer access-token');
    request.flush({ success: true, message: 'تمام', data: {} });
  });

  it('never attaches a bearer token to public-only endpoints, even when signed in', () => {
    tokens.setTokens('access-token', 'refresh-token');

    http.get(`${API}/api/v1/catalog/products`).subscribe();
    http.post(`${API}/api/v1/identity/login`, {}).subscribe();

    const browse = backend.expectOne(`${API}/api/v1/catalog/products`);
    const login = backend.expectOne(`${API}/api/v1/identity/login`);

    expect(browse.request.headers.has('Authorization')).toBe(false);
    expect(login.request.headers.has('Authorization')).toBe(false);

    browse.flush({ success: true, message: 'تمام', data: { items: [] } });
    login.flush({ success: true, message: 'تمام', data: {} });
  });

  it('refreshes once and retries a 401 at most once', () => {
    tokens.setTokens('old-access', 'refresh-token');

    let result: unknown;
    http.get(`${API}/api/v1/cart`).subscribe((value) => (result = value));

    const first = backend.expectOne(`${API}/api/v1/cart`);
    expect(first.request.headers.get('Authorization')).toBe('Bearer old-access');
    first.flush({ success: false, message: 'انتهت الجلسة' }, { status: 401, statusText: 'Unauthorized' });

    const refresh = backend.expectOne(`${API}/api/v1/identity/refresh`);
    refresh.flush({
      success: true,
      message: 'تمام',
      data: { accessToken: 'new-access', refreshToken: 'new-refresh', expiresInSeconds: 3600 },
    });

    const retried = backend.expectOne(`${API}/api/v1/cart`);
    expect(retried.request.headers.get('Authorization')).toBe('Bearer new-access');
    retried.flush({ success: true, message: 'تمام', data: { ok: true } });

    expect(result).toEqual({ success: true, message: 'تمام', data: { ok: true } });
  });

  it('shares a single refresh across concurrent 401s', () => {
    tokens.setTokens('old-access', 'refresh-token');

    http.get(`${API}/api/v1/cart`).subscribe();
    http.get(`${API}/api/v1/orders/mine`).subscribe();

    const cart = backend.expectOne(`${API}/api/v1/cart`);
    const orders = backend.expectOne(`${API}/api/v1/orders/mine`);
    cart.flush({ success: false, message: 'انتهت الجلسة' }, { status: 401, statusText: 'Unauthorized' });
    orders.flush({ success: false, message: 'انتهت الجلسة' }, { status: 401, statusText: 'Unauthorized' });

    const refreshes = backend.match(`${API}/api/v1/identity/refresh`);
    expect(refreshes.length).toBe(1);
    refreshes[0].flush({
      success: true,
      message: 'تمام',
      data: { accessToken: 'new-access', refreshToken: 'new-refresh', expiresInSeconds: 3600 },
    });

    const retriedCart = backend.expectOne(`${API}/api/v1/cart`);
    const retriedOrders = backend.expectOne(`${API}/api/v1/orders/mine`);
    expect(retriedCart.request.headers.get('Authorization')).toBe('Bearer new-access');
    expect(retriedOrders.request.headers.get('Authorization')).toBe('Bearer new-access');

    retriedCart.flush({ success: true, message: 'تمام', data: {} });
    retriedOrders.flush({ success: true, message: 'تمام', data: {} });
  });
});
