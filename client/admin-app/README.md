# admin-app — Angular (admin) — NOT scaffolded yet

Scaffold later, after Mohamed confirms the UI library.
Angular Material is **proposed** (RTL support), not confirmed.

```bash
cd client
ng new admin-app --standalone --routing --style=scss
# PROPOSED, NOT CONFIRMED: ng add @angular/material
```

Admin app: orders, products / availability toggle, delivery,
couriers, settings (free delivery / slots / capacity), stats.
Dev port: 4201. JWT auth for admin/staff only.
