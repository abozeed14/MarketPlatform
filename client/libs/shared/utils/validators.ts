import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Form validators aligned with the API's own rules.
 *
 * Phone handling mirrors the backend `PhoneNumberNormalizer`: it accepts the
 * local Egyptian form `01[0125]XXXXXXXX`, `+20` + the mobile digits, and the
 * `0020…` form, and normalizes all of them to `+20…`. Valid international
 * numbers are not rejected merely for not starting with `01`.
 */

const EGYPTIAN_LOCAL = /^01[0125]\d{8}$/;
const EGYPTIAN_PLUS = /^\+20(1[0125]\d{8})$/;
const EGYPTIAN_ZERO_ZERO = /^0020(1[0125]\d{8})$/;
const EGYPTIAN_BARE = /^20(1[0125]\d{8})$/;
/** Generic E.164, so a genuinely international number is not blocked. */
const E164 = /^\+[1-9]\d{6,14}$/;

/** Strips spaces, dashes, dots and parentheses used as visual separators. */
function stripPhoneSeparators(value: string): string {
  return value.replace(/[\s().-]/g, '');
}

/**
 * Normalizes a phone number to the API's stored form.
 *
 * @returns `+20…` for an Egyptian mobile, the cleaned `+<country><number>` for a
 * valid international number, or `null` when the input is not a usable number.
 */
export function normalizePhone(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = stripPhoneSeparators(value.trim());
  if (!cleaned) return null;

  if (EGYPTIAN_LOCAL.test(cleaned)) return `+20${cleaned.slice(1)}`;

  const plus = EGYPTIAN_PLUS.exec(cleaned);
  if (plus) return `+20${plus[1]}`;

  const doubleZero = EGYPTIAN_ZERO_ZERO.exec(cleaned);
  if (doubleZero) return `+20${doubleZero[1]}`;

  const bare = EGYPTIAN_BARE.exec(cleaned);
  if (bare) return `+20${bare[1]}`;

  if (E164.test(cleaned)) return cleaned;

  return null;
}

/** True when the value is a usable Egyptian mobile or a valid international number. */
export function isValidPhone(value: string | null | undefined): boolean {
  return normalizePhone(value) !== null;
}

/**
 * True only for Egyptian mobile numbers, whichever accepted form is used.
 * Use this when the flow strictly requires an Egyptian number.
 */
export function isEgyptianMobile(value: string | null | undefined): boolean {
  const normalized = normalizePhone(value);
  return normalized !== null && /^\+201[0125]\d{8}$/.test(normalized);
}

/** `^[0-9]{6}$` — the phone/reset OTP length enforced by the API. */
export function isValidOtpCode(value: string | null | undefined): boolean {
  return typeof value === 'string' && /^\d{6}$/.test(value.trim());
}

/** Minimum 8 characters — the API's only password rule. */
export function isValidPassword(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.length >= 8;
}

/** Optional username alias: trimmed length 3–20 when provided. */
export function isValidUsername(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value.trim() === '') return true;
  const length = value.trim().length;
  return length >= 3 && length <= 20;
}

/** Angular validator for a required, usable phone number. */
export function phoneValidator(): ValidatorFn {
  return (control: AbstractControl<string | null>): ValidationErrors | null => {
    const value = control.value;
    if (value === null || value === undefined || value.trim() === '') return null;
    return isValidPhone(value) ? null : { phone: true };
  };
}

/** Angular validator for a phone number that must be Egyptian. */
export function egyptianPhoneValidator(): ValidatorFn {
  return (control: AbstractControl<string | null>): ValidationErrors | null => {
    const value = control.value;
    if (value === null || value === undefined || value.trim() === '') return null;
    return isEgyptianMobile(value) ? null : { egyptianPhone: true };
  };
}

/** Angular validator for the 6-digit OTP code. */
export function otpValidator(): ValidatorFn {
  return (control: AbstractControl<string | null>): ValidationErrors | null => {
    const value = control.value;
    if (value === null || value === undefined || value.trim() === '') return null;
    return isValidOtpCode(value) ? null : { otp: true };
  };
}

/** Angular validator for the optional username alias. */
export function usernameValidator(): ValidatorFn {
  return (control: AbstractControl<string | null>): ValidationErrors | null => {
    return isValidUsername(control.value) ? null : { username: true };
  };
}

/**
 * True only for an absolute `http`/`https` URL with a host — the rule the API
 * applies to `ImageUrl` on categories (§2.2/§2.12) and products (§2.5/§2.6),
 * which otherwise answers 400 "Image URL must be an absolute http or https URL.".
 * A blank/absent value is the caller's concern: this only judges what it is given.
 */
export function isAbsoluteHttpUrl(value: string | null | undefined): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname !== '';
}
