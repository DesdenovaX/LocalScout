import { cleanShoppingQuantity, formatShoppingItemName, localizeShoppingQuantity, splitShoppingQuantity } from "./shoppingText";

export type ShoppingVoiceDraftLike = {
  serviceName: string;
  quantity?: string;
  linkedKeyword?: string;
};

export type NormalizedShoppingDraft = {
  serviceName: string;
  quantity?: string;
  linkedKeyword?: string;
};

export function normalizeVoiceShoppingDraft(item: ShoppingVoiceDraftLike): NormalizedShoppingDraft {
  const parsed = splitShoppingQuantity(item.serviceName);
  const quantity = localizeShoppingQuantity(item.quantity ?? parsed.quantity, "en");
  return {
    serviceName: parsed.name,
    quantity: quantity || undefined,
    linkedKeyword: item.linkedKeyword,
  };
}

export function normalizeShoppingItemFields(serviceName: string, quantity?: string) {
  return {
    serviceName: formatShoppingItemName(serviceName),
    quantity: cleanShoppingQuantity(quantity),
  };
}
