/**
 * Date/time display formatting.
 *
 * The API sends UTC timestamps. The store operates in Egypt, so all user-facing
 * date/time values are rendered in `Africa/Cairo` with Arabic-Indic digits
 * (`ar-EG`). Formatting only — no date maths, no business rules here.
 */

const DISPLAY_LOCALE = 'ar-EG';
const DISPLAY_TIME_ZONE = 'Africa/Cairo';

const dateTimeFormatter = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  timeZone: DISPLAY_TIME_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short',
});

const dateFormatter = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  timeZone: DISPLAY_TIME_ZONE,
  dateStyle: 'medium',
});

const timeFormatter = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  timeZone: DISPLAY_TIME_ZONE,
  timeStyle: 'short',
});

/**
 * Parses an API timestamp. A value with no timezone offset is treated as UTC
 * (the API contract is UTC), so it is not silently read as browser-local time.
 */
export function parseApiDate(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

  if (typeof value === 'number') {
    const fromNumber = new Date(value);
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber;
  }

  const needsUtcMarker = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) && !/([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  const parsed = new Date(needsUtcMarker ? `${value}Z` : value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** `12 يناير 2026، 3:45 م` — full date and time in Africa/Cairo. */
export function formatDateTime(value: string | number | Date | null | undefined): string {
  const date = parseApiDate(value);
  return date ? dateTimeFormatter.format(date) : '';
}

/** `12 يناير 2026` — date only in Africa/Cairo. */
export function formatDate(value: string | number | Date | null | undefined): string {
  const date = parseApiDate(value);
  return date ? dateFormatter.format(date) : '';
}

/** `3:45 م` — time only in Africa/Cairo. */
export function formatTime(value: string | number | Date | null | undefined): string {
  const date = parseApiDate(value);
  return date ? timeFormatter.format(date) : '';
}
