// Backend access shared by both apps: DTOs, the API foundation, and the
// HTTP interceptor. Feature-specific services are added per phase under
// `services/`; Phase 5A intentionally ships none.
export * from './models';
export * from './api/app-environment';
export * from './api/api-error';
export * from './api/api.service';
export * from './api/api.interceptor';
