# customer-app — Angular (customer) — NOT scaffolded yet

Scaffold later, after Mohamed confirms the UI library.
Angular Material is **proposed** (RTL support), not confirmed.
PrimeNG / Tailwind-only are the alternatives.

```bash
cd client
ng new customer-app --standalone --routing --style=scss
cd customer-app
ng add @angular/pwa
# PROPOSED, NOT CONFIRMED: ng add @angular/material
```

Customer app: browse, cart, one-page checkout, track by order
number + phone, PWA. Cart saved locally. Dev port: 4200.
