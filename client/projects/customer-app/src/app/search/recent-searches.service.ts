import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'mp.recent-searches';
const MAX_RECENT = 8;

/**
 * The customer's recent search terms.
 *
 * Client-only, exactly as the approved design asks: nothing is sent to or
 * stored on the server. The list lives in `localStorage` (last 8, newest first)
 * and is mirrored in a signal so the search screen stays reactive; reading it
 * once at construction is the "in-session cache" — no repeat storage reads
 * while the shopper types or taps.
 *
 * Every storage access is guarded: a browser in private mode, or a test
 * environment without `localStorage`, simply behaves as if the list were empty
 * rather than throwing.
 */
@Injectable({ providedIn: 'root' })
export class RecentSearchesService {
  private readonly items = signal<readonly string[]>(this.read());
  readonly recent = this.items.asReadonly();

  /** Adds a term to the front of the list (de-duplicated, capped at 8). */
  add(raw: string): void {
    const value = raw.trim();
    if (value.length === 0) return;
    const next = [value, ...this.items().filter((item) => item !== value)].slice(0, MAX_RECENT);
    this.items.set(next);
    this.write(next);
  }

  /** Empties the list (and storage). */
  clear(): void {
    this.items.set([]);
    this.write([]);
  }

  private read(): string[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((value): value is string => typeof value === 'string').slice(0, MAX_RECENT)
        : [];
    } catch {
      return [];
    }
  }

  private write(values: readonly string[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(values));
    } catch {
      // Storage unavailable (private mode / quota) — the in-memory list still works.
    }
  }
}
