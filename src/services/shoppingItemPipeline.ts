import { cleanShoppingQuantity, formatShoppingItemName, localizeShoppingQuantity, splitShoppingQuantity } from "./shoppingText";
import { parseVoicePriority } from "./shoppingPriority";
import type { ShoppingPriority } from "../types/shoppingItem";

export type ShoppingVoiceDraftLike = {
  serviceName: string;
  quantity?: string;
  linkedKeyword?: string;
  priority?: ShoppingPriority;
};

export type NormalizedShoppingDraft = {
  serviceName: string;
  quantity?: string;
  linkedKeyword?: string;
  priority: ShoppingPriority;
};

export function normalizeVoiceShoppingDraft(item: ShoppingVoiceDraftLike): NormalizedShoppingDraft {
  const tagged = parseVoicePriority(item.serviceName);
  const parsed = splitShoppingQuantity(tagged.text);
  const quantity = localizeShoppingQuantity(item.quantity ?? parsed.quantity, "en");
  return {
    serviceName: parsed.name,
    quantity: quantity || undefined,
    linkedKeyword: item.linkedKeyword,
    priority: tagged.priority === "high" || item.priority === "high" ? "high" : "normal",
  };
}

export function normalizeShoppingItemFields(serviceName: string, quantity?: string) {
  return {
    serviceName: formatShoppingItemName(serviceName),
    quantity: cleanShoppingQuantity(quantity),
  };
}
