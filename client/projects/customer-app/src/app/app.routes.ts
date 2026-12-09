import { Routes } from '@angular/router';

/**
 * Customer browse routes only (Phase 5B). Cart, checkout, tracking and account
 * screens are out of scope for this phase.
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
    path: 'product/:id',
    title: 'تفاصيل المنتج — ماركت الاقصي',
    loadComponent: () =>
      import('./product-details/product-details-page').then((m) => m.ProductDetailsPage),
  },
  { path: '**', redirectTo: '' },
];
