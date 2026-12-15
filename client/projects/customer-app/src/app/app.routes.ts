import { Routes } from '@angular/router';
import { authGuard } from '@shared/auth';

/**
 * Customer app routes. Browse (Phase 5B) plus the ordering flow (Phase 5C):
 * cart, checkout, tracking and the account area. Account and order history are
 * behind `authGuard`; the API remains the security boundary.
 */
export const routes: Routes = [
  {
    path: '',
    title: 'ماركت الاقصي',
    loadComponent: () => import('./home/home-page').then((m) => m.HomePage),
  },
  {
    path: 'products',
    title: 'كل المنتجات — ماركت الاقصي',
    loadComponent: () => import('./catalog/catalog-page').then((m) => m.CatalogPage),
  },
  {
    path: 'categories',
    title: 'الأقسام — ماركت الاقصي',
    loadComponent: () => import('./categories/categories-page').then((m) => m.CategoriesPage),
  },
  {
    path: 'product/:id',
    title: 'تفاصيل المنتج — ماركت الاقصي',
    loadComponent: () =>
      import('./product-details/product-details-page').then((m) => m.ProductDetailsPage),
  },
  {
    path: 'cart',
    title: 'سلة المشتريات — ماركت الاقصي',
    loadComponent: () => import('./cart/cart-page').then((m) => m.CartPage),
  },
  {
    path: 'checkout',
    title: 'إتمام الطلب — ماركت الاقصي',
    loadComponent: () => import('./checkout/checkout-page').then((m) => m.CheckoutPage),
  },
  {
    path: 'checkout/success',
    title: 'تم استلام طلبك — ماركت الاقصي',
    loadComponent: () =>
      import('./order-success/order-success-page').then((m) => m.OrderSuccessPage),
  },
  {
    path: 'track',
    title: 'تتبع الطلب — ماركت الاقصي',
    loadComponent: () => import('./track/track-page').then((m) => m.TrackPage),
  },
  {
    path: 'login',
    title: 'تسجيل الدخول — ماركت الاقصي',
    loadComponent: () => import('./login/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'account',
    title: 'حسابي — ماركت الاقصي',
    canActivate: [authGuard],
    loadComponent: () => import('./account/account-page').then((m) => m.AccountPage),
  },
  {
    path: 'orders',
    title: 'طلباتي — ماركت الاقصي',
    loadComponent: () => import('./orders/orders-page').then((m) => m.OrdersPage),
  },
  { path: '**', redirectTo: '' },
];
