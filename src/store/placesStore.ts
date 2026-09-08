import { retainPhoto, releasePhotos } from "../services/photos";
import { assertDataWritable } from "../services/dataMaintenance";
import { create } from "zustand";
import { v4 as uuid } from "uuid";
import { Place, PlaceDraft } from "../types/place";
import { readJson } from "../services/storage";
import { matchesKeyword } from "../services/fuzzyMatch";
import { getPlaceSearchTerms } from "../services/placeLabels";
import { getPlacePhoneNumbers } from "../services/placePhones";
import {
  countPlacesInDatabase,
  cleanupUnreferencedPlacePhotos,
  legacyPlacesMigrationCompleted,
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
  // CR-04: mutations resolve only when the ordered write queue commits the
  // row, and reject (after SQLite reconciliation) when the write fails.
  addPlace: (draft: PlaceDraft) => Promise<Place>;
  updatePlace: (id: string, draft: Partial<PlaceDraft>) => Promise<void>;
  updatePlacePrivateFields: (
    id: string,
    draft: Pick<Partial<PlaceDraft>, "personalRating" | "ratingQuality" | "ratingPrice" | "personalNote" | "publicNote">
  ) => Promise<void>;
  deletePlace: (id: string) => Promise<void>;
  importPlaces: (places: Place[]) => Promise<void>;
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

function enqueuePhotoWrite(task: () => Promise<void>, photos: string[]) {
  const owner = {};
  for (const uri of photos) retainPhoto(owner, uri);
  return enqueuePlaceWrite(async () => {
    try {
      await task();
    } finally {
      releasePhotos(owner);
    }
    await cleanupUnreferencedPlacePhotos().catch(() => undefined);
  });
}
export function requestPhotoCleanup(): Promise<void> {
  try {
    assertDataWritable();
  } catch {
    return Promise.resolve();
  }
  const next = pendingWrites.then(() => cleanupUnreferencedPlacePhotos());
  pendingWrites = next.catch(() => undefined);
  return pendingWrites;
}

export async function awaitPendingPlaceWrites(throwOnError = true): Promise<void> {
  let observed: Promise<void>;
  do {
    observed = pendingWrites;
    await observed;
  } while (observed !== pendingWrites);
  const error = usePlacesStore.getState().lastWriteError;
  if (error && throwOnError) throw new Error(error);
}

export const usePlacesStore = create<PlacesState>((set, get) => ({
  places: [],
  hydrated: false,
  totalCount: 0,
  lastWriteError: null,
  hydrate: async () => {
    // CR-03: skip the legacy MMKV read entirely once migration completed —
    // deleted/cleared places must not resurrect through the legacy source.
    const legacyPlaces = legacyPlacesMigrationCompleted() ? [] : readJson<Place[]>(PLACES_KEY, []).map(preparePlace);
    await migrateLegacyPlacesToDatabase(legacyPlaces);
    await cleanupUnreferencedPlacePhotos().catch(() => undefined);
    const [places, totalCount] = await Promise.all([loadPlacesPageFromDatabase(MEMORY_SNAPSHOT_LIMIT, 0), countPlacesInDatabase()]);
    set({ places, totalCount, hydrated: true });
  },
  addPlace: (draft) => {
    assertDataWritable();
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
    // CR-04: return the queued write so the caller awaits real persistence;
    // a rejection means the durable write failed (state was reconciled).
    return enqueuePhotoWrite(async () => {
      await upsertPlaceInDatabase(place);
    }, [...place.photos, ...(place.menuPhotos ?? [])]).then(() => place);
  },
  updatePlace: (id, draft) => {
    assertDataWritable();
    const places = get().places.map((place) => {
      if (place.id !== id) {
        return place;
      }
      const nextName = "name" in draft ? draft.name?.trim() || undefined : place.name;
      return preparePlace({ ...place, ...draft, name: nextName, updatedAt: new Date().toISOString() });
    });
    set({ places, lastWriteError: null });
    // CR-04: awaitable update; rejects when the durable write fails.
    return enqueuePhotoWrite(async () => {
      const existing = await getPlaceFromDatabase(id);
      if (!existing) return;
      const nextName = "name" in draft ? draft.name?.trim() || undefined : existing.name;
      await upsertPlaceInDatabase(preparePlace({ ...existing, ...draft, name: nextName, updatedAt: new Date().toISOString() }));
    }, [...(draft.photos ?? []), ...(draft.menuPhotos ?? [])]);
  },
  updatePlacePrivateFields: (id, draft) => {
    assertDataWritable();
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

    // CR-04: awaitable update; rejects when the durable write fails.
    return enqueuePlaceWrite(async () => {
      const existing = await getPlaceFromDatabase(id);
      if (!existing) {
        return;
      }
      await updatePlacePrivateFieldsInDatabase(preparePlace({ ...existing, ...draft, updatedAt: now }));
    });
  },
  deletePlace: (id) => {
    assertDataWritable();
    const places = get().places.filter((place) => place.id !== id);
    set({ places, totalCount: Math.max(0, get().totalCount - 1), lastWriteError: null });
    // CR-04: awaitable delete; rejects when the durable write fails.
    return enqueuePlaceWrite(() => deletePlaceFromDatabase(id));
  },
  importPlaces: (importedPlaces) => {
    assertDataWritable();
    const byId = new Map<string, Place>();
    [...get().places, ...importedPlaces.map(preparePlace)].forEach((place) => {
      byId.set(place.id, place);
    });
    const places = Array.from(byId.values())
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MEMORY_SNAPSHOT_LIMIT);
    set({ places, totalCount: Math.max(get().totalCount, places.length), hydrated: true, lastWriteError: null });
    // CR-04: awaitable import; rejects when the durable write fails.
    return enqueuePhotoWrite(
      async () => {
        await upsertPlacesInDatabase(importedPlaces.map(preparePlace));
        set({ totalCount: await countPlacesInDatabase() });
      },
      importedPlaces.flatMap((place) => [...(place.photos ?? []), ...(place.menuPhotos ?? [])])
    );
  },
  replacePlaces: async (replacementPlaces) => {
    assertDataWritable();
    const prepared = replacementPlaces.map(preparePlace).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    set({ places: prepared.slice(0, MEMORY_SNAPSHOT_LIMIT), totalCount: prepared.length, hydrated: true, lastWriteError: null });
    await enqueuePhotoWrite(
      () => replaceAllPlacesInDatabase(prepared),
      prepared.flatMap((place) => [...(place.photos ?? []), ...(place.menuPhotos ?? [])])
    );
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
