import { create } from "zustand";
import { FIXED_CATEGORIES } from "../constants/categories";
import { cleanCategoryName, getManagedCategories, sameCategoryName, saveManagedCategories } from "../services/categories";
import { getTermIdentityKey } from "../services/termFormatting";

type CategoriesState = {
  categories: string[];
  hydrate: () => void;
  addCategory: (category: string) => boolean;
  updateCategory: (currentCategory: string, nextCategory: string) => boolean;
  deleteCategory: (category: string) => void;
  resetCategories: () => void;
};

const sameStoredCategory = (a: string, b: string) => getTermIdentityKey(a) === getTermIdentityKey(b);

export const useCategoriesStore = create<CategoriesState>((set, get) => ({
  categories: getManagedCategories(),
  hydrate: () => set({ categories: getManagedCategories() }),
  addCategory: (category) => {
    const clean = cleanCategoryName(category);
    if (!clean || get().categories.some((item) => sameCategoryName(item, clean))) {
      return false;
    }
    const categories = saveManagedCategories([...get().categories, clean]);
    set({ categories });
    return true;
  },
  updateCategory: (currentCategory, nextCategory) => {
    const clean = cleanCategoryName(nextCategory);
    const categories = get().categories;
    if (!clean || categories.some((item) => !sameStoredCategory(item, currentCategory) && sameCategoryName(item, clean))) {
      return false;
    }
    const updated = saveManagedCategories(categories.map((item) => (sameStoredCategory(item, currentCategory) ? clean : item)));
    set({ categories: updated });
    return true;
  },
  deleteCategory: (category) => {
    const categories = saveManagedCategories(get().categories.filter((item) => !sameStoredCategory(item, category)));
    set({ categories });
  },
  resetCategories: () => {
    const categories = saveManagedCategories([...FIXED_CATEGORIES]);
    set({ categories });
  },
}));
