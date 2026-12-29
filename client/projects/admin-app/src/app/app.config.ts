import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';

import { routes } from './app.routes';
import { APP_ENVIRONMENT, apiInterceptor } from '@shared/data-access';
import { AUTH_FORBIDDEN_ROUTE, AUTH_LOGIN_ROUTE } from '@shared/auth';
import { environment } from '../environments/environment';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([apiInterceptor])),
    { provide: APP_ENVIRONMENT, useValue: environment },
    // Admin-app navigation targets for the shared guards: a missing session
    // goes to the login screen, a wrong role to the "not allowed" screen.
    { provide: AUTH_LOGIN_ROUTE, useValue: '/login' },
    { provide: AUTH_FORBIDDEN_ROUTE, useValue: '/forbidden' },
  ],
};
