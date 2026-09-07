import { create } from "zustand";
import { v4 as uuid } from "uuid";
import { Place, PlaceDraft } from "../types/place";
import { readJson } from "../services/storage";
import { matchesKeyword } from "../services/fuzzyMatch";
import { getPlaceSearchTerms } from "../services/placeLabels";
import { getPlacePhoneNumbers } from "../services/placePhones";
import {
  countPlacesInDatabase,
  deletePlaceFromDatabase,
  getPlaceFromDatabase,
  loadPlacesPageFromDatabase,
  migrateLegacyPlacesToDatabase,
  preparePlaceForDatabase,
  replaceAllPlacesInDatabase,
  searchPlacesInDatabase,
  updatePlacePrivateFieldsInDatabase,
  upsertPlaceInDatabase,
  upsertPlacesInDatabase,
} from "../services/placeDatabase";

const PLACES_KEY = "places";
const MEMORY_SNAPSHOT_LIMIT = 1_000;

type PlacesState = {
  places: Place[];
  hydrated: boolean;
  totalCount: number;
  lastWriteError: string | null;
  hydrate: () => Promise<void>;
  addPlace: (draft: PlaceDraft) => Place;
  updatePlace: (id: string, draft: Partial<PlaceDraft>) => void;
  updatePlacePrivateFields: (
    id: string,
    draft: Pick<Partial<PlaceDraft>, "personalRating" | "ratingQuality" | "ratingPrice" | "personalNote" | "publicNote">
  ) => void;
  deletePlace: (id: string) => void;
  importPlaces: (places: Place[]) => void;
  replacePlaces: (places: Place[]) => Promise<void>;
  searchPlaces: (keyword: string) => Place[];
  searchPlacesAsync: (keyword: string, limit?: number) => Promise<Place[]>;
  getPlace: (id: string) => Place | undefined;
  getPlaceAsync: (id: string) => Promise<Place | undefined>;
};

const preparePlace = (place: Place) => {
  const normalized = preparePlaceForDatabase(place);
  normalized.searchTerms = getPlaceSearchTerms(normalized);
  normalized.searchText = normalized.searchTerms.join(" ").toLocaleLowerCase();
  return normalized;
};

// Persist in order, then reconcile from SQLite only when the queue is idle.
// Never restore a captured optimistic snapshot over a newer mutation.
let pendingWrites: Promise<void> = Promise.resolve();
let writeGeneration = 0;

function enqueuePlaceWrite(task: () => Promise<void>): Promise<void> {
  const generation = ++writeGeneration;
  const run = async () => {
    try {
      await task();
    } catch (error) {
      usePlacesStore.setState({ lastWriteError: error instanceof Error ? error.message : String(error) });
      throw error;
    } finally {
      if (generation === writeGeneration) {
        const [places, totalCount] = await Promise.all([loadPlacesPageFromDatabase(MEMORY_SNAPSHOT_LIMIT, 0), countPlacesInDatabase()]);
        if (generation === writeGeneration) {
          usePlacesStore.setState({ places, totalCount, hydrated: true });
        }
      }
    }
  };
  const next = pendingWrites.then(run, run);
  pendingWrites = next.catch((error: unknown) => {
    usePlacesStore.setState({ lastWriteError: error instanceof Error ? error.message : String(error) });
  });
  return next;
}

export async function awaitPendingPlaceWrites(): Promise<void> {
  let observed: Promise<void>;
  do {
    observed = pendingWrites;
    await observed;
  } while (observed !== pendingWrites);
  const error = usePlacesStore.getState().lastWriteError;
  if (error) throw new Error(error);
}

export const usePlacesStore = create<PlacesState>((set, get) => ({
  places: [],
  hydrated: false,
  totalCount: 0,
  lastWriteError: null,
  hydrate: async () => {
    const legacyPlaces = readJson<Place[]>(PLACES_KEY, []).map(preparePlace);
    await migrateLegacyPlacesToDatabase(legacyPlaces);
    const [places, totalCount] = await Promise.all([loadPlacesPageFromDatabase(MEMORY_SNAPSHOT_LIMIT, 0), countPlacesInDatabase()]);
    set({ places, totalCount, hydrated: true });
  },
  addPlace: (draft) => {
    const now = new Date().toISOString();
    const phoneNumbers = getPlacePhoneNumbers(draft);
    const place: Place = preparePlace({
      ...draft,
      id: draft.id ?? uuid(),
      name: draft.name?.trim() || undefined,
      photos: draft.photos ?? [],
      menuPhotos: draft.menuPhotos ?? [],
      keywords: draft.keywords ?? [],
      categories: draft.categories ?? [],
      phoneNumber: phoneNumbers[0],
      phoneNumbers,
      createdAt: now,
      updatedAt: now,
    });

    const places = [place, ...get().places.filter((candidate) => candidate.id !== place.id)].slice(0, MEMORY_SNAPSHOT_LIMIT);
    set({ places, totalCount: Math.max(get().totalCount + 1, places.length), hydrated: true, lastWriteError: null });
    void enqueuePlaceWrite(async () => {
      await upsertPlaceInDatabase(place);
    }).catch(() => {
      // The queue reconciles failed writes from SQLite.
    });
    return place;
  },
  updatePlace: (id, draft) => {
    const places = get().places.map((place) => {
      if (place.id !== id) {
        return place;
      }
      const nextName = "name" in draft ? draft.name?.trim() || undefined : place.name;
      return preparePlace({ ...place, ...draft, name: nextName, updatedAt: new Date().toISOString() });
    });
    set({ places, lastWriteError: null });
    void enqueuePlaceWrite(async () => {
      const existing = await getPlaceFromDatabase(id);
      if (!existing) return;
      const nextName = "name" in draft ? draft.name?.trim() || undefined : existing.name;
      await upsertPlaceInDatabase(preparePlace({ ...existing, ...draft, name: nextName, updatedAt: new Date().toISOString() }));
    }).catch(() => {
      // The queue reconciles failed writes from SQLite.
    });
  },
  updatePlacePrivateFields: (id, draft) => {
    const now = new Date().toISOString();
    let updatedPlace: Place | undefined;

    const places = get().places.map((place) => {
      if (place.id !== id) {
        return place;
      }
      updatedPlace = preparePlace({ ...place, ...draft, updatedAt: now });
      return updatedPlace;
    });
    set({ places, lastWriteError: null });

    void enqueuePlaceWrite(async () => {
      const existing = await getPlaceFromDatabase(id);
      if (!existing) {
        return;
      }
      await updatePlacePrivateFieldsInDatabase(preparePlace({ ...existing, ...draft, updatedAt: now }));
    }).catch(() => {
      // Out-of-memory place write failed; queue surfaced it via lastWriteError.
    });
  },
  deletePlace: (id) => {
    const places = get().places.filter((place) => place.id !== id);
    set({ places, totalCount: Math.max(0, get().totalCount - 1), lastWriteError: null });
    void enqueuePlaceWrite(() => deletePlaceFromDatabase(id)).catch(() => {
      // The queue reconciles failed writes from SQLite.
    });
  },
  importPlaces: (importedPlaces) => {
    const byId = new Map<string, Place>();
    [...get().places, ...importedPlaces.map(preparePlace)].forEach((place) => {
      byId.set(place.id, place);
    });
    const places = Array.from(byId.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MEMORY_SNAPSHOT_LIMIT);
    set({ places, totalCount: Math.max(get().totalCount, places.length), hydrated: true, lastWriteError: null });
    void enqueuePlaceWrite(async () => {
      await upsertPlacesInDatabase(importedPlaces.map(preparePlace));
      set({ totalCount: await countPlacesInDatabase() });
    }).catch(() => {
      // The queue reconciles failed writes from SQLite.
    });
  },
  replacePlaces: async (replacementPlaces) => {
    const prepared = replacementPlaces.map(preparePlace).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    set({ places: prepared.slice(0, MEMORY_SNAPSHOT_LIMIT), totalCount: prepared.length, hydrated: true, lastWriteError: null });
    await enqueuePlaceWrite(() => replaceAllPlacesInDatabase(prepared));
    set({ totalCount: await countPlacesInDatabase() });
  },
  searchPlaces: (keyword) => {
    const value = keyword.trim().toLowerCase();
    if (!value) {
      return [];
    }
    return get().places.filter((place) => place.searchText?.includes(value) ?? matchesKeyword(value, getPlaceSearchTerms(place)));
  },
  searchPlacesAsync: async (keyword, limit = 100) => {
    const results = await searchPlacesInDatabase(keyword, { limit });
    if (results.length > 0) {
      return results;
    }
    return get().searchPlaces(keyword).slice(0, limit);
  },
  getPlace: (id) => get().places.find((place) => place.id === id),
  getPlaceAsync: async (id) => get().places.find((place) => place.id === id) ?? getPlaceFromDatabase(id),
}));
