import { create } from "zustand";
import { cleanTagName, getManagedTags, sameTagName, saveManagedTags } from "../services/tags";
import { getTermIdentityKey } from "../services/termFormatting";

type TagsState = {
  tags: string[];
  hydrate: () => void;
  addTag: (tag: string) => boolean;
  updateTag: (currentTag: string, nextTag: string) => boolean;
  deleteTag: (tag: string) => void;
  resetTags: () => void;
};

const sameStoredTag = (a: string, b: string) => getTermIdentityKey(a) === getTermIdentityKey(b);

export const useTagsStore = create<TagsState>((set, get) => ({
  tags: getManagedTags(),
  hydrate: () => set({ tags: getManagedTags() }),
  addTag: (tag) => {
    const clean = cleanTagName(tag);
    if (!clean || get().tags.some((item) => sameTagName(item, clean))) {
      return false;
    }
    const tags = saveManagedTags([...get().tags, clean]);
    set({ tags });
    return true;
  },
  updateTag: (currentTag, nextTag) => {
    const clean = cleanTagName(nextTag);
    const tags = get().tags;
    if (!clean || tags.some((item) => !sameStoredTag(item, currentTag) && sameTagName(item, clean))) {
      return false;
    }
    const updated = saveManagedTags(tags.map((item) => (sameStoredTag(item, currentTag) ? clean : item)));
    set({ tags: updated });
    return true;
  },
  deleteTag: (tag) => {
    const tags = saveManagedTags(get().tags.filter((item) => !sameStoredTag(item, tag)));
    set({ tags });
  },
  resetTags: () => {
    const tags = saveManagedTags([]);
    set({ tags });
  },
}));
