import * as IntentLauncher from "expo-intent-launcher";
import { Linking, Platform } from "react-native";
import { getWhatsAppPhoneNumber } from "./placePhones";

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

function getScheme(url: string) {
  return url.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
}

export async function openTrustedUrl(url: string, allowedSchemes: string[]) {
  const scheme = getScheme(url);
  if (!scheme || !allowedSchemes.includes(scheme)) {
    return false;
  }

  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

export function openHttpsUrl(url: string) {
  return openTrustedUrl(url, ["https"]);
}

export async function openExternalHttpsUrl(url: string) {
  if (getScheme(url) !== "https") {
    return false;
  }

  if (Platform.OS === "android") {
    try {
      await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        category: "android.intent.category.BROWSABLE",
        data: url,
        flags: 0x10000000,
      });
      return true;
    } catch {
      // Fall through to the normal HTTPS resolver if Android cannot resolve the intent.
    }
  }

  return openHttpsUrl(url);
}

export function openTelUrl(phoneNumber: string) {
  const sanitized = phoneNumber.replace(/[^\d+#*]/g, "");
  if (!sanitized) {
    return false;
  }
  return openTrustedUrl(`tel:${sanitized}`, ["tel"]);
}

export function openWhatsAppNumber(phoneNumber: string, countryCode?: string) {
  const whatsappNumber = getWhatsAppPhoneNumber(phoneNumber, countryCode);
  if (!whatsappNumber) {
    return false;
  }
  return openTrustedUrl(`whatsapp://send?phone=${whatsappNumber}`, ["whatsapp"]);
}

export function openWhatsAppText(text: string) {
  const safeText = text.replace(CONTROL_CHARS, " ").trim().slice(0, 1000);
  if (!safeText) {
    return false;
  }
  return openTrustedUrl(`whatsapp://send?text=${encodeURIComponent(safeText)}`, ["whatsapp"]);
}
