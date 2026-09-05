export type ShoppingPriority = "high" | "medium" | "low";

export type ShoppingList = {
  id: string;
  name: string;
  notificationsEnabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ShoppingItem = {
  id: string;
  listId: string;
  serviceName: string;
  quantity?: string;
  linkedKeyword?: string;
  isLinked: boolean;
  notificationsEnabled: boolean;
  priority: ShoppingPriority;
  dueDate?: string;
  isCompleted: boolean;
  createdAt: string;
};

export type ShoppingItemDraft = Pick<ShoppingItem, "serviceName" | "priority"> &
  Partial<Pick<ShoppingItem, "quantity" | "linkedKeyword" | "dueDate" | "notificationsEnabled">>;
