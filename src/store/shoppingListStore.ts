import { create } from "zustand";
import { v4 as uuid } from "uuid";
import { loadShoppingSnapshotSync, replaceShoppingSnapshotSync } from "../services/appDatabase";
import { readJson, storage } from "../services/storage";
import { getBestShoppingCategory } from "../services/shoppingIntent";
import { cleanShoppingQuantity, formatShoppingItemName } from "../services/shoppingText";
import { ShoppingItem, ShoppingItemDraft, ShoppingList } from "../types/shoppingItem";
import { usePlacesStore } from "./placesStore";
import { cancelScheduledNotificationsForItem } from "../services/notifications";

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
  refreshLinks: () => void;
  resetShoppingLists: () => void;
};

const hasLinkedPlace = (serviceName: string, linkedKeyword?: string) => {
  const query = getBestShoppingCategory(serviceName, linkedKeyword) || serviceName;
  return usePlacesStore.getState().searchPlaces(query).length > 0;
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
    if (
      item.listId !== listId ||
      item.serviceName !== serviceName ||
      item.quantity !== quantity ||
      item.notificationsEnabled !== notificationsEnabled
    ) {
      migrated = true;
    }
    return { ...item, listId, serviceName, quantity, notificationsEnabled };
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

export const useShoppingListStore = create<ShoppingListState>((set, get) => ({
  ...loaded,
  hydrate: () => set(loadShoppingState()),
  selectList: (id) => {
    if (!get().lists.some((list) => list.id === id)) {
      return;
    }
    persist(get().lists, get().items, id);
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
    const lists = [...current.lists, list];
    persist(lists, current.items, list.id);
    set({ lists, activeListId: list.id });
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
    const lists = current.lists.map((list) => (list.id === id ? { ...list, name: cleanName, updatedAt: new Date().toISOString() } : list));
    persist(lists, current.items, current.activeListId);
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
    persist(lists, items, activeListId);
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
    }
    persist(lists, current.items, current.activeListId);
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
    persist(current.lists, items, current.activeListId);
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
    return current.items.filter((item) => enabledListIds.has(item.listId) && item.notificationsEnabled);
  },
  addItem: (draft) => {
    const item = createShoppingItem(draft, get().activeListId);
    const items = [item, ...get().items];
    persist(get().lists, items, get().activeListId);
    set({ items });
    return item;
  },
  addItems: (drafts) => {
    const activeListId = get().activeListId;
    const newItems = drafts.map((draft) => createShoppingItem(draft, activeListId));
    const items = [...newItems, ...get().items];
    persist(get().lists, items, activeListId);
    set({ items });
    return newItems;
  },
  updateItem: (id, draft) => {
    const current = get();
    const items = current.items.map((item) => {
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
        quantity: draft.quantity !== undefined ? cleanShoppingQuantity(draft.quantity) : next.quantity,
        linkedKeyword,
        isLinked:
          draft.serviceName !== undefined || draft.linkedKeyword !== undefined ? hasLinkedPlace(serviceName, linkedKeyword) : next.isLinked,
      };
    });
    const updated = items.find((item) => item.id === id);
    if (
      updated &&
      ((draft.dueDate !== undefined && !updated.dueDate) || (draft.notificationsEnabled === false && !updated.notificationsEnabled))
    ) {
      void cancelScheduledNotificationsForItem(updated.id).catch(() => undefined);
    }
    persist(current.lists, items, current.activeListId);
    set({ items });
  },
  completeItem: (id) => {
    const current = get();
    const items = current.items.filter((item) => item.id !== id);
    void cancelScheduledNotificationsForItem(id).catch(() => undefined);
    persist(current.lists, items, current.activeListId);
    set({ items });
  },
  removeItem: (id) => {
    const current = get();
    const items = current.items.filter((item) => item.id !== id);
    void cancelScheduledNotificationsForItem(id).catch(() => undefined);
    persist(current.lists, items, current.activeListId);
    set({ items });
  },
  refreshLinks: () => {
    const current = get();
    const items = current.items.map((item) => ({
      ...item,
      isLinked: hasLinkedPlace(item.serviceName, item.linkedKeyword),
    }));
    persist(current.lists, items, current.activeListId);
    set({ items });
  },
  resetShoppingLists: () => {
    const defaultList = createDefaultList();
    get().items.forEach((item) => void cancelScheduledNotificationsForItem(item.id).catch(() => undefined));
    persist([defaultList], [], defaultList.id);
    set({ lists: [defaultList], items: [], activeListId: defaultList.id });
  },
}));

function createShoppingItem(draft: ShoppingItemDraft, listId: string): ShoppingItem {
  const serviceName = formatShoppingItemName(draft.serviceName);
  const linkedKeyword = getBestShoppingCategory(serviceName, draft.linkedKeyword);
  return {
    id: uuid(),
    listId,
    serviceName,
    quantity: cleanShoppingQuantity(draft.quantity),
    linkedKeyword,
    isLinked: hasLinkedPlace(serviceName, linkedKeyword),
    notificationsEnabled: draft.notificationsEnabled ?? true,
    priority: draft.priority,
    dueDate: draft.dueDate,
    isCompleted: false,
    createdAt: new Date().toISOString(),
  };
}
