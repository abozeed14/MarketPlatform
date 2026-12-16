import { Routes } from '@angular/router';
import { roleGuard } from '@shared/auth';

/**
 * Admin app routes.
 *
 * `/login` and `/forbidden` are chrome-free screens; everything else renders
 * inside the `AdminShell` and is gated by the shared `roleGuard`
 * (`Admin`/`Staff` only). The API remains the real security boundary — the
 * guard only shapes navigation. Orders, catalog, delivery, store settings and
 * notifications are all live.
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
      {
        path: 'catalog',
        title: 'الكتالوج — لوحة تحكم ماركت الاقصي',
        loadComponent: () => import('./catalog/catalog-shell').then((m) => m.CatalogShell),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'products' },
          {
            path: 'products',
            title: 'المنتجات — لوحة تحكم ماركت الاقصي',
            loadComponent: () =>
              import('./catalog/products-page').then((m) => m.ProductsPage),
          },
          {
            path: 'products/new',
            title: 'منتج جديد — لوحة تحكم ماركت الاقصي',
            loadComponent: () =>
              import('./catalog/product-form-page').then((m) => m.ProductFormPage),
          },
          {
            path: 'products/:id',
            title: 'تعديل المنتج — لوحة تحكم ماركت الاقصي',
            loadComponent: () =>
              import('./catalog/product-form-page').then((m) => m.ProductFormPage),
          },
          {
            path: 'categories',
            title: 'الأقسام — لوحة تحكم ماركت الاقصي',
            loadComponent: () =>
              import('./catalog/categories-page').then((m) => m.CategoriesPage),
          },
        ],
      },
      {
        path: 'delivery',
        title: 'التوصيل — لوحة تحكم ماركت الاقصي',
        loadComponent: () => import('./delivery/delivery-shell').then((m) => m.DeliveryShell),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'zones' },
          {
            path: 'zones',
            title: 'مناطق التوصيل — لوحة تحكم ماركت الاقصي',
            loadComponent: () => import('./delivery/zones-page').then((m) => m.ZonesPage),
          },
          {
            path: 'slots',
            title: 'مواعيد التوصيل — لوحة تحكم ماركت الاقصي',
            loadComponent: () => import('./delivery/slots-page').then((m) => m.SlotsPage),
          },
          {
            path: 'couriers',
            title: 'المناديب — لوحة تحكم ماركت الاقصي',
            loadComponent: () => import('./delivery/couriers-page').then((m) => m.CouriersPage),
          },
        ],
      },
      {
        path: 'settings',
        title: 'إعدادات المتجر — لوحة تحكم ماركت الاقصي',
        loadComponent: () => import('./settings/settings-page').then((m) => m.SettingsPage),
      },
      {
        path: 'notifications',
        title: 'الإشعارات — لوحة تحكم ماركت الاقصي',
        loadComponent: () =>
          import('./notifications/notifications-page').then((m) => m.NotificationsPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
