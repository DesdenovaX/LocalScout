import { isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";
import type { Place } from "../types/place";

const MAX_PHONE_LENGTH = 40;
const PHONE_CHARS = /[^\d+()\-\s#*]/g;
const DEFAULT_COUNTRY_CODE: CountryCode = "EG";
const MOBILE_TYPES = new Set(["MOBILE"]);

export function normalizePhoneNumber(value: unknown) {
  if (typeof value !== "string") {
    return "";
  }
  const clean = normalizeDigits(value).replace(PHONE_CHARS, "").replace(/\s+/g, " ").trim().slice(0, MAX_PHONE_LENGTH);
  return clean.replace(/\D/g, "").length >= 5 ? clean : "";
}

export function normalizePhoneNumbers(values: unknown[]) {
  return Array.from(new Set(values.map(normalizePhoneNumber).filter(Boolean)));
}

export function getPlacePhoneNumbers(place: Pick<Place, "phoneNumber" | "phoneNumbers">) {
  return normalizePhoneNumbers([...(place.phoneNumbers ?? []), place.phoneNumber]);
}

export function formatPhoneNumberForDisplay(value: unknown, countryCode?: string) {
  const parsed = parseLocalScoutPhoneNumber(value, countryCode);
  if (parsed?.isPossible()) {
    return parsed.formatInternational();
  }
  return normalizePhoneNumber(value);
}

export function getWhatsAppPhoneNumber(value: unknown, countryCode?: string) {
  const parsed = parseLocalScoutPhoneNumber(value, countryCode);
  if (!parsed?.isValid() || !isLikelyMobileNumber(parsed)) {
    return undefined;
  }
  return parsed.number.replace(/\D/g, "");
}

export function canUseWhatsAppNumber(value: unknown, countryCode?: string) {
  return Boolean(getWhatsAppPhoneNumber(value, countryCode));
}

function parseLocalScoutPhoneNumber(value: unknown, countryCode?: string) {
  const normalized = normalizePhoneNumber(value);
  if (!normalized) {
    return undefined;
  }

  try {
    return parsePhoneNumberFromString(normalized, getDefaultParseCountry(countryCode));
  } catch {
    return undefined;
  }
}

function getDefaultParseCountry(countryCode?: string) {
  const supportedCountryCode = normalizeCountryCode(countryCode);
  if (supportedCountryCode) {
    return supportedCountryCode;
  }
  return countryCode ? undefined : DEFAULT_COUNTRY_CODE;
}

function normalizeCountryCode(value: unknown): CountryCode | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const clean = value.trim().toUpperCase();
  return isSupportedCountry(clean) ? (clean as CountryCode) : undefined;
}

function isLikelyMobileNumber(parsed: NonNullable<ReturnType<typeof parsePhoneNumberFromString>>) {
  return MOBILE_TYPES.has(parsed.getType() ?? "");
}

function normalizeDigits(value: string) {
  return value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => {
    const code = digit.charCodeAt(0);
    if (code >= 0x0660 && code <= 0x0669) {
      return String(code - 0x0660);
    }
    if (code >= 0x06f0 && code <= 0x06f9) {
      return String(code - 0x06f0);
    }
    return digit;
  });
}
