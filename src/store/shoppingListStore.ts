import { getDataGeneration, isDataGenerationCurrent } from "../services/dataMaintenance";
import { create } from "zustand";
import { v4 as uuid } from "uuid";
import {
  deleteShoppingItemSync,
  deleteShoppingListSync,
  loadShoppingSnapshotSync,
  replaceShoppingSnapshotSync,
  upsertShoppingItemSync,
  upsertShoppingItemsSync,
  updateShoppingLinksSync,
  upsertShoppingListSync,
  writeActiveShoppingListSync,
} from "../services/appDatabase";
import { searchPlacesInDatabase } from "../services/placeDatabase";
import { readJson, storage } from "../services/storage";
import { getBestShoppingCategory } from "../services/shoppingIntent";
import { createShoppingLinkRefreshCoordinator } from "../services/shoppingLinkRefresh";
import { normalizeShoppingItemFields } from "../services/shoppingItemPipeline";
import { cleanShoppingQuantity, formatShoppingItemName } from "../services/shoppingText";
import { ShoppingItem, ShoppingItemDraft, ShoppingList } from "../types/shoppingItem";
import { usePlacesStore } from "./placesStore";
import { cancelScheduledNotificationsForItem, reconcileShoppingReminders } from "../services/notifications";

const SHOPPING_KEY = "shopping_items";
const LISTS_KEY = "shopping_lists";
const ACTIVE_LIST_KEY = "active_shopping_list";
export const DEFAULT_SHOPPING_LIST_ID = "default-shopping-list";

type ShoppingListState = {
  activeListId: string;
  items: ShoppingItem[];
  lists: ShoppingList[];
  hydrate: () => void;
  selectList: (id: string) => void;
  addList: (name: string) => ShoppingList | undefined;
  renameList: (id: string, name: string) => boolean;
  removeList: (id: string) => boolean;
  toggleListNotifications: (id: string) => void;
  toggleItemNotifications: (id: string) => ShoppingItem | undefined;
  getActiveItems: () => ShoppingItem[];
  getNotificationItems: () => ShoppingItem[];
  addItem: (draft: ShoppingItemDraft) => ShoppingItem;
  addItems: (drafts: ShoppingItemDraft[]) => ShoppingItem[];
  updateItem: (id: string, draft: Partial<ShoppingItem>) => void;
  completeItem: (id: string) => void;
  removeItem: (id: string) => void;
  refreshLinks: () => Promise<boolean>;
  resetShoppingLists: () => void;
};

// CR-18: link detection must see the FULL place dataset. The in-memory
// snapshot is bounded (page-load), so a matching older place beyond it made
// items look unlinked. Detection is now database-backed; synchronous callers
// get an optimistic value and reconcile through refreshLinks.
const hasLinkedPlaceSync = (serviceName: string, linkedKeyword?: string) => {
  const query = getBestShoppingCategory(serviceName, linkedKeyword) || serviceName;
  return usePlacesStore.getState().searchPlaces(query).length > 0;
};

const queryLinkedPlaceInDatabase = async (serviceName: string, linkedKeyword?: string) => {
  const query = getBestShoppingCategory(serviceName, linkedKeyword) || serviceName;
  const results = await searchPlacesInDatabase(query, { limit: 1 });
  return results.length > 0;
};

const createDefaultList = (): ShoppingList => ({
  id: DEFAULT_SHOPPING_LIST_ID,
  name: "Home",
  notificationsEnabled: true,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

const normalizeName = (name: string) => name.trim().replace(/\s+/g, " ");

const persist = (lists: ShoppingList[], items: ShoppingItem[], activeListId: string) => {
  replaceShoppingSnapshotSync({ lists, items, activeListId });
};

const loadShoppingState = () => {
  const databaseSnapshot = loadShoppingSnapshotSync();
  let lists = databaseSnapshot?.lists ?? readJson<ShoppingList[]>(LISTS_KEY, []);
  let items = databaseSnapshot?.items ?? readJson<ShoppingItem[]>(SHOPPING_KEY, []);
  let migrated = false;

  if (lists.length === 0) {
    lists = [createDefaultList()];
    migrated = true;
  }

  const knownListIds = new Set(lists.map((list) => list.id));
  items = items.map((item) => {
    const listId = item.listId && knownListIds.has(item.listId) ? item.listId : lists[0].id;
    const serviceName = formatShoppingItemName(item.serviceName);
    const quantity = cleanShoppingQuantity(item.quantity);
    const notificationsEnabled = item.notificationsEnabled ?? true;
    const priority: ShoppingItem["priority"] = item.priority === "high" ? "high" : "normal";
    if (
      item.listId !== listId ||
      item.serviceName !== serviceName ||
      item.quantity !== quantity ||
      item.notificationsEnabled !== notificationsEnabled ||
      item.priority !== priority
    ) {
      migrated = true;
    }
    return { ...item, listId, serviceName, quantity, notificationsEnabled, priority };
  });

  let activeListId = databaseSnapshot?.activeListId || storage.getString(ACTIVE_LIST_KEY) || lists[0].id;
  if (!knownListIds.has(activeListId)) {
    activeListId = lists[0].id;
    migrated = true;
  }

  if (migrated) {
    persist(lists, items, activeListId);
  }

  return { activeListId, items, lists };
};

const loaded = loadShoppingState();

export const useShoppingListStore = create<ShoppingListState>((set, get) => {
  const linkRefresh = createShoppingLinkRefreshCoordinator<ShoppingItem[]>({
    getSnapshot: () => ({ generation: getDataGeneration(), items: get().items }),
    isGenerationCurrent: isDataGenerationCurrent,
    reconcile: async (items) => ({
      value: await Promise.all(
        items.map(async (item) => ({
          ...item,
          isLinked: await queryLinkedPlaceInDatabase(item.serviceName, item.linkedKeyword),
        }))
      ),
      ok: true,
    }),
    commit: (reconciled) => {
      const current = get();
      updateShoppingLinksSync(reconciled.filter((item, index) => item.isLinked !== current.items[index]?.isLinked));
      set({ items: reconciled });
    },
  });

  return {
    ...loaded,
    hydrate: () => set(loadShoppingState()),
    selectList: (id) => {
      if (!get().lists.some((list) => list.id === id)) {
        return;
      }
      // CR-22: selecting a list writes only the active-list value.
      writeActiveShoppingListSync(id);
      set({ activeListId: id });
    },
    addList: (name) => {
      const cleanName = normalizeName(name);
      if (!cleanName) {
        return undefined;
      }
      const current = get();
      if (current.lists.some((list) => list.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
        return undefined;
      }
      const list: ShoppingList = {
        id: uuid(),
        name: cleanName,
        notificationsEnabled: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      // CR-22: single-row insert + lightweight active-list write.
      upsertShoppingListSync(list);
      writeActiveShoppingListSync(list.id);
      set({ lists: [...current.lists, list], activeListId: list.id });
      return list;
    },
    renameList: (id, name) => {
      const cleanName = normalizeName(name);
      if (!cleanName) {
        return false;
      }
      const current = get();
      if (current.lists.some((list) => list.id !== id && list.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
        return false;
      }
      let renamed: ShoppingList | undefined;
      const lists = current.lists.map((list) => {
        if (list.id !== id) {
          return list;
        }
        renamed = { ...list, name: cleanName, updatedAt: new Date().toISOString() };
        return renamed;
      });
      if (!renamed) {
        return false;
      }
      // CR-22: write only the renamed list.
      upsertShoppingListSync(renamed);
      set({ lists });
      return true;
    },
    removeList: (id) => {
      const current = get();
      if (current.lists.length <= 1) {
        return false;
      }
      const lists = current.lists.filter((list) => list.id !== id);
      if (lists.length === current.lists.length) {
        return false;
      }
      const items = current.items.filter((item) => item.listId !== id);
      const activeListId = current.activeListId === id ? lists[0].id : current.activeListId;
      current.items
        .filter((item) => item.listId === id)
        .forEach((item) => void cancelScheduledNotificationsForItem(item.id).catch(() => undefined));
      // CR-22: delete the list and its items in one small transaction; fix
      // the active list with a lightweight write when it was removed.
      deleteShoppingListSync(id);
      if (activeListId !== current.activeListId) {
        writeActiveShoppingListSync(activeListId);
      }
      set({ lists, items, activeListId });
      return true;
    },
    toggleListNotifications: (id) => {
      const current = get();
      const target = current.lists.find((list) => list.id === id);
      const lists = current.lists.map((list) =>
        list.id === id ? { ...list, notificationsEnabled: !list.notificationsEnabled, updatedAt: new Date().toISOString() } : list
      );
      if (target && target.notificationsEnabled) {
        // Turning notifications OFF must also drop already-scheduled reminders
        // for this list's items (audit P1).
        current.items
          .filter((item) => item.listId === id)
          .forEach((item) => void cancelScheduledNotificationsForItem(item.id).catch(() => undefined));
      } else if (target && !target.notificationsEnabled) {
        // CR-14: turning notifications back ON must reschedule future due
        // reminders for this list's eligible (non-completed) items — they were
        // canceled when the list was toggled off.
        void reconcileShoppingReminders(current.items.filter((item) => item.listId === id && item.notificationsEnabled));
      }
      // CR-22: write only the toggled list.
      upsertShoppingListSync(lists.find((list) => list.id === id)!);
      set({ lists });
    },
    toggleItemNotifications: (id) => {
      const current = get();
      let updatedItem: ShoppingItem | undefined;
      const items = current.items.map((item) => {
        if (item.id !== id) {
          return item;
        }
        updatedItem = { ...item, notificationsEnabled: !item.notificationsEnabled };
        return updatedItem;
      });
      if (!updatedItem) {
        return undefined;
      }
      if (updatedItem.notificationsEnabled === false) {
        void cancelScheduledNotificationsForItem(updatedItem.id).catch(() => undefined);
      }
      // CR-22: write only the changed row.
      upsertShoppingItemSync(updatedItem);
      set({ items });
      return updatedItem;
    },
    getActiveItems: () => {
      const current = get();
      return current.items.filter((item) => item.listId === current.activeListId);
    },
    getNotificationItems: () => {
      const current = get();
      const enabledListIds = new Set(current.lists.filter((list) => list.notificationsEnabled).map((list) => list.id));
      // CR-15: completed items are not actionable — exclude them from all
      // scheduling/proximity eligibility. Restored/updated rows that carry
      // isCompleted must not fire proximity or due-date notifications.
      return current.items.filter((item) => enabledListIds.has(item.listId) && item.notificationsEnabled && !item.isCompleted);
    },
    addItem: (draft) => {
      const item = createShoppingItem(draft, get().activeListId);
      // CR-22: single-row insert instead of a whole-snapshot rewrite.
      upsertShoppingItemSync(item);
      set({ items: [item, ...get().items] });
      void get()
        .refreshLinks()
        .catch(() => undefined);
      return item;
    },
    addItems: (drafts) => {
      const activeListId = get().activeListId;
      const newItems = drafts.map((draft) => createShoppingItem(draft, activeListId));
      // CR-22: row-level inserts instead of a whole-snapshot rewrite.
      upsertShoppingItemsSync(newItems);
      set({ items: [...newItems, ...get().items] });
      void get()
        .refreshLinks()
        .catch(() => undefined);
      return newItems;
    },
    updateItem: (id, draft) => {
      const current = get();
      const items = current.items.map((item): ShoppingItem => {
        if (item.id !== id) {
          return item;
        }
        const next = { ...item, ...draft };
        const serviceName = draft.serviceName !== undefined ? formatShoppingItemName(draft.serviceName) : next.serviceName;
        const linkedKeyword =
          draft.serviceName !== undefined || draft.linkedKeyword !== undefined
            ? getBestShoppingCategory(serviceName, draft.linkedKeyword)
            : next.linkedKeyword;
        return {
          ...next,
          serviceName,
          priority: next.priority === "high" ? "high" : "normal",
          quantity: draft.quantity !== undefined ? cleanShoppingQuantity(draft.quantity) : next.quantity,
          linkedKeyword,
          isLinked:
            draft.serviceName !== undefined || draft.linkedKeyword !== undefined
              ? hasLinkedPlaceSync(serviceName, linkedKeyword)
              : next.isLinked,
        };
      });
      const updated = items.find((item) => item.id === id);
      if (
        updated &&
        ((draft.dueDate !== undefined && !updated.dueDate) || (draft.notificationsEnabled === false && !updated.notificationsEnabled))
      ) {
        void cancelScheduledNotificationsForItem(updated.id).catch(() => undefined);
      }
      // CR-22: write only the changed row.
      if (updated) {
        upsertShoppingItemSync(updated);
      }
      set({ items });
      void get()
        .refreshLinks()
        .catch(() => undefined);
    },
    completeItem: (id) => {
      void cancelScheduledNotificationsForItem(id).catch(() => undefined);
      // CR-22: completion removes the row; write only that row's deletion.
      deleteShoppingItemSync(id);
      set({ items: get().items.filter((item) => item.id !== id) });
    },
    removeItem: (id) => {
      void cancelScheduledNotificationsForItem(id).catch(() => undefined);
      // CR-22: single-row delete instead of a whole-snapshot rewrite.
      deleteShoppingItemSync(id);
      set({ items: get().items.filter((item) => item.id !== id) });
    },
    refreshLinks: () => linkRefresh.refresh(),
    resetShoppingLists: () => {
      const defaultList = createDefaultList();
      get().items.forEach((item) => void cancelScheduledNotificationsForItem(item.id).catch(() => undefined));
      persist([defaultList], [], defaultList.id);
      set({ lists: [defaultList], items: [], activeListId: defaultList.id });
    },
  };
});

function createShoppingItem(draft: ShoppingItemDraft, listId: string): ShoppingItem {
  const normalized = normalizeShoppingItemFields(draft.serviceName, draft.quantity);
  const serviceName = normalized.serviceName;
  const linkedKeyword = getBestShoppingCategory(serviceName, draft.linkedKeyword);
  return {
    id: uuid(),
    listId,
    serviceName,
    quantity: normalized.quantity,
    linkedKeyword,
    isLinked: hasLinkedPlaceSync(serviceName, linkedKeyword),
    notificationsEnabled: draft.notificationsEnabled ?? true,
    priority: draft.priority === "high" ? "high" : "normal",
    dueDate: draft.dueDate,
    isCompleted: false,
    createdAt: new Date().toISOString(),
  };
}
