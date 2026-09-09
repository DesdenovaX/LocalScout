export type RefreshSnapshot<T> = {
  generation: number;
  items: T;
};

export type RefreshOutcome<T> = {
  value: T;
  ok: boolean;
};

type ShoppingLinkRefreshCoordinatorOptions<T> = {
  getSnapshot: () => RefreshSnapshot<T>;
  isGenerationCurrent: (generation: number) => boolean;
  reconcile: (items: T) => Promise<RefreshOutcome<T>>;
  commit: (items: T) => void;
  maxAttempts?: number;
};

/**
 * Coalesces link refreshes and retries when another caller changes the item
 * snapshot while the database queries are in flight.
 */
export function createShoppingLinkRefreshCoordinator<T>({
  getSnapshot,
  isGenerationCurrent,
  reconcile,
  commit,
  maxAttempts = 4,
}: ShoppingLinkRefreshCoordinatorOptions<T>) {
  let inFlight: Promise<boolean> | undefined;

  const refresh = () => {
    if (inFlight) {
      return inFlight;
    }

    const run = async () => {
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        const snapshot = getSnapshot();
        if (!isGenerationCurrent(snapshot.generation)) {
          return false;
        }

        let outcome: RefreshOutcome<T>;
        try {
          outcome = await reconcile(snapshot.items);
        } catch {
          return false;
        }

        if (!isGenerationCurrent(snapshot.generation)) {
          return false;
        }

        const latest = getSnapshot();
        if (latest.items !== snapshot.items) {
          continue;
        }

        try {
          commit(outcome.value);
        } catch {
          return false;
        }
        return outcome.ok;
      }
      return false;
    };

    let tracked: Promise<boolean>;
    tracked = run().finally(() => {
      if (inFlight === tracked) {
        inFlight = undefined;
      }
    });
    inFlight = tracked;
    return tracked;
  };

  return { refresh };
}
