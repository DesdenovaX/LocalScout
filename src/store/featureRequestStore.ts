import { create } from "zustand";
import { v4 as uuid } from "uuid";
import { readAppJsonSync, writeAppJsonSync } from "../services/appDatabase";
import { readJson } from "../services/storage";

const FEATURE_REQUESTS_KEY = "feature_requests";

export type FeatureRequestVote = "up" | "down";
export type FeatureRequestStatus = "new" | "inProgress" | "planned";

export type FeatureRequestItem = {
  id: string;
  title?: string;
  titleKey?: string;
  votes: number;
  status: FeatureRequestStatus;
  userVote?: FeatureRequestVote;
  createdAt?: string;
  custom?: boolean;
};

type FeatureRequestState = {
  requests: FeatureRequestItem[];
  hydrate: () => void;
  addRequest: (title: string) => boolean;
  voteRequest: (id: string, vote: FeatureRequestVote) => void;
};

const seedRequests: FeatureRequestItem[] = [
  {
    id: "photo-name-extraction",
    titleKey: "featureRequests.seed.photoNameExtraction",
    votes: 36,
    status: "planned",
  },
  {
    id: "route-open-hours",
    titleKey: "featureRequests.seed.routeOpenHours",
    votes: 28,
    status: "new",
  },
];

const persist = (requests: FeatureRequestItem[]) => writeAppJsonSync(FEATURE_REQUESTS_KEY, requests);

function loadRequests() {
  const saved = readAppJsonSync<FeatureRequestItem[]>(FEATURE_REQUESTS_KEY, [], readJson<FeatureRequestItem[]>(FEATURE_REQUESTS_KEY, []));
  const byId = new Map<string, FeatureRequestItem>();
  seedRequests.forEach((request) => byId.set(request.id, request));
  saved.forEach((request) => byId.set(request.id, request));
  return Array.from(byId.values()).sort((a, b) => b.votes - a.votes || a.id.localeCompare(b.id));
}

function voteValue(vote?: FeatureRequestVote) {
  if (vote === "up") {
    return 1;
  }
  if (vote === "down") {
    return -1;
  }
  return 0;
}

export const useFeatureRequestStore = create<FeatureRequestState>((set, get) => ({
  requests: loadRequests(),
  hydrate: () => set({ requests: loadRequests() }),
  addRequest: (title) => {
    const clean = title.trim().replace(/\s+/g, " ");
    if (!clean) {
      return false;
    }
    const duplicate = get().requests.some((request) => {
      const requestTitle = request.title?.trim().toLocaleLowerCase();
      return requestTitle === clean.toLocaleLowerCase();
    });
    if (duplicate) {
      return false;
    }
    const next: FeatureRequestItem[] = [
      {
        id: uuid(),
        title: clean,
        votes: 1,
        status: "new",
        userVote: "up",
        createdAt: new Date().toISOString(),
        custom: true,
      },
      ...get().requests,
    ];
    const sorted = next.sort((a, b) => b.votes - a.votes || a.id.localeCompare(b.id));
    persist(sorted);
    set({ requests: sorted });
    return true;
  },
  voteRequest: (id, vote) => {
    const next = get()
      .requests.map((request) => {
        if (request.id !== id) {
          return request;
        }
        const nextVote = request.userVote === vote ? undefined : vote;
        const delta = voteValue(nextVote) - voteValue(request.userVote);
        return {
          ...request,
          votes: Math.max(0, request.votes + delta),
          userVote: nextVote,
        };
      })
      .sort((a, b) => b.votes - a.votes || a.id.localeCompare(b.id));
    persist(next);
    set({ requests: next });
  },
}));
