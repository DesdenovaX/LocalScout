type TrackingOperations = {
  isStarted: () => Promise<boolean>;
  requestPermission: () => Promise<boolean>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  cancelNotifications: () => Promise<void>;
};
// A single controller outlives React effects. Native operations never overlap.
export function createTrackingController(operations: TrackingOperations) {
  let desired = false;
  let dirty = false;
  let pending: Promise<void> = Promise.resolve();
  const reconcile = async () => {
    while (dirty) {
      dirty = false;
      const started = await operations.isStarted();
      if (!desired) {
        if (started) await operations.stop();
        await operations.cancelNotifications();
      } else if (!started) {
        const permitted = await operations.requestPermission();
        if (permitted && desired) {
          await operations.start();
          // A disable can arrive while the native start is still pending.
          if (!desired) dirty = true;
        }
      }
    }
  };
  return {
    setDesired(value: boolean): Promise<void> {
      desired = value;
      dirty = true;
      const next = pending.then(reconcile, reconcile);
      pending = next.catch(() => undefined);
      return next;
    },
  };
}
