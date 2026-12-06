// Demonstrates: building hashed customer data for the Conversions API: normalise, SHA-256, Bangladesh phone to E.164, raw browser signals left unhashed.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

import crypto from 'crypto';

/**
 * Helpers for building the Conversions API `user_data` object.
 *
 * Meta requires personally identifiable fields (email, phone, name, location)
 * to be normalized and SHA-256 hashed before they leave our server. The
 * browser-context fields (fbp, fbc, IP, user agent) are sent raw, per Meta's
 * spec — they are matching signals, not PII, and must NOT be hashed.
 *
 * Reference: https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters
 */

/** Lowercase, trim, and SHA-256 hash a single value. Returns undefined for empty input. */
export function sha256(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return undefined;
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

/**
 * Normalize a Bangladeshi phone number to E.164 digits (no `+`) before hashing.
 * Meta wants country code + number, digits only. Local numbers like
 * `01712345678` become `8801712345678`; already-international inputs are kept.
 */
export function normalizePhone(phone: string | undefined | null): string | undefined {
  if (!phone) return undefined;
  let digits = phone.replace(/\D/g, '');
  if (!digits) return undefined;

  if (digits.startsWith('00')) digits = digits.slice(2); // strip intl 00 prefix
  if (digits.startsWith('880')) return digits; // already has BD country code
  if (digits.startsWith('0')) return `880${digits.slice(1)}`; // local: drop 0, add 880
  if (digits.length === 10) return `880${digits}`; // bare subscriber number
  return digits;
}

/** Split a full name into first/last for the `fn` / `ln` fields. */
function splitName(name: string | undefined | null): { first?: string; last?: string } {
  if (!name) return {};
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return {};
  if (parts.length === 1) return { first: parts[0] };
  return { first: parts[0], last: parts.slice(1).join(' ') };
}

/** Hashed + raw customer signals accepted by the Conversions API. */
export interface MetaUserData {
  em?: string[];
  ph?: string[];
  fn?: string[];
  ln?: string[];
  ct?: string[];
  st?: string[];
  zp?: string[];
  country?: string[];
  client_ip_address?: string;
  client_user_agent?: string;
  fbp?: string;
  fbc?: string;
}

export interface BuildUserDataInput {
  email?: string;
  phone?: string;
  name?: string;
  city?: string;
  district?: string;
  postalCode?: string;
  /** Two-letter ISO country code (defaults to `bd`). */
  country?: string;
  // Raw browser-context signals — never hashed.
  fbp?: string;
  fbc?: string;
  ip?: string;
  userAgent?: string;
}

/**
 * Build a Conversions API `user_data` object: PII is normalized + SHA-256
 * hashed into single-element arrays; browser signals are attached raw. Only
 * fields with a value are included so we never send empty hashes.
 */
export function buildUserData(input: BuildUserDataInput): MetaUserData {
  const userData: MetaUserData = {};

  const em = sha256(input.email);
  if (em) userData.em = [em];

  const ph = sha256(normalizePhone(input.phone));
  if (ph) userData.ph = [ph];

  const { first, last } = splitName(input.name);
  const fn = sha256(first);
  if (fn) userData.fn = [fn];
  const ln = sha256(last);
  if (ln) userData.ln = [ln];

  const ct = sha256(input.city?.replace(/\s+/g, ''));
  if (ct) userData.ct = [ct];

  const st = sha256(input.district?.replace(/\s+/g, ''));
  if (st) userData.st = [st];

  const zp = sha256(input.postalCode);
  if (zp) userData.zp = [zp];

  const country = sha256(input.country ?? 'bd');
  if (country) userData.country = [country];

  if (input.ip) userData.client_ip_address = input.ip;
  if (input.userAgent) userData.client_user_agent = input.userAgent;
  if (input.fbp) userData.fbp = input.fbp;
  if (input.fbc) userData.fbc = input.fbc;

  return userData;
}
