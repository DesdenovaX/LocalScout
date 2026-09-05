import { DependencyList, useEffect, useRef } from "react";

export function useDevRenderTimer(label: string, deps: DependencyList = []) {
  // Date.now() here is safe: useRef initializer runs once on mount, not on every render.
  // eslint-disable-next-line react-hooks/purity
  const startRef = useRef(Date.now());

  useEffect(() => {
    if (!__DEV__) {
      return;
    }
    const elapsed = Date.now() - startRef.current;
    console.info(`[LocalScout perf] ${label}: ${elapsed}ms`);
    startRef.current = Date.now();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
