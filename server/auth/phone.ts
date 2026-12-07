import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export interface NormalizedPhone {
  phoneNumber: string; // E.164 e.g. +919876543210
  countryCode: string; // ISO-2 e.g. IN
}

export function normalizePhoneNumber(
  rawPhone: string,
  defaultCountry?: string
): NormalizedPhone | null {
  const cleaned = rawPhone.trim();
  if (!cleaned) return null;

  const country = defaultCountry?.trim().toUpperCase() as CountryCode | undefined;
  const parsed = parsePhoneNumberFromString(cleaned, country);
  if (!parsed || !parsed.isValid()) {
    return null;
  }

  return {
    phoneNumber: parsed.number,
    countryCode: parsed.country || country || 'US',
  };
}
