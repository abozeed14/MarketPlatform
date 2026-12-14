import { InjectionToken } from '@angular/core';

/**
 * Runtime environment contract shared by both apps. Each app supplies its own
 * `environment.ts` / `environment.prod.ts` value through this token.
 * Never put secrets, tokens, or credentials in environment files.
 */
export interface AppEnvironment {
  readonly production: boolean;
  readonly apiBaseUrl: string;
}

export const APP_ENVIRONMENT = new InjectionToken<AppEnvironment>('APP_ENVIRONMENT');
