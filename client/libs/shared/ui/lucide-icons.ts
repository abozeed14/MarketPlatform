import { Provider } from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';

type IconSet = Parameters<typeof LucideAngularModule.pick>[0];

/**
 * Providers that register the Lucide icons a component renders.
 *
 * Lucide's icon component resolves icons by name from an injected registry, so
 * it must be told which icons exist. Registering the set per component — instead
 * of once in `app.config.ts` — keeps every component (including the shared ones)
 * self contained and testable, because tests don't run the bootstrap providers.
 *
 * `pick()` returns a `ModuleWithProviders` whose providers Angular forbids in a
 * standalone component's `imports`, so they are returned as plain providers for
 * the component's `providers` array.
 */
export function provideIcons(icons: IconSet): Provider[] {
  return (LucideAngularModule.pick(icons).providers ?? []) as Provider[];
}
