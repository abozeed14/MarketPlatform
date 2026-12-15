import { Routes } from '@angular/router';
import { roleGuard } from '@shared/auth';

/**
 * Admin app routes.
 *
 * `/login` and `/forbidden` are chrome-free screens; everything else renders
 * inside the `AdminShell` and is gated by the shared `roleGuard`
 * (`Admin`/`Staff` only). The API remains the real security boundary — the
 * guard only shapes navigation. Because the shell is a task that has not been
 * built yet (catalog, delivery, settings, notifications), its nav lists those
 * sections as disabled "قريبًا" items rather than dead links.
 */
export const routes: Routes = [
  {
    path: 'login',
    title: 'تسجيل الدخول — لوحة تحكم ماركت الاقصي',
    loadComponent: () => import('./login/admin-login-page').then((m) => m.AdminLoginPage),
  },
  {
    path: 'forbidden',
    title: 'غير مصرّح — لوحة تحكم ماركت الاقصي',
    loadComponent: () => import('./forbidden/forbidden-page').then((m) => m.ForbiddenPage),
  },
  {
    path: '',
    canActivate: [roleGuard(['Admin', 'Staff'])],
    loadComponent: () => import('./shell/admin-shell').then((m) => m.AdminShell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'orders' },
      {
        path: 'orders',
        title: 'الطلبات — لوحة تحكم ماركت الاقصي',
        loadComponent: () => import('./orders/orders-list-page').then((m) => m.OrdersListPage),
      },
      {
        path: 'orders/:orderNumber',
        title: 'تفاصيل الطلب — لوحة تحكم ماركت الاقصي',
        loadComponent: () => import('./orders/order-details-page').then((m) => m.OrderDetailsPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
