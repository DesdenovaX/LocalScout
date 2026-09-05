import { useCallback, useEffect, useState } from "react";
import { PlaceLocation } from "../types/place";
import { getCurrentLocation, requestForegroundLocation } from "../services/location";

type LocationOptions = Parameters<typeof getCurrentLocation>[0];

async function resolveLocation(options: LocationOptions) {
  const permission = await requestForegroundLocation();
  if (!permission.granted) {
    return { granted: false, location: undefined };
  }
  const location = await getCurrentLocation(options);
  return { granted: true, location };
}

const FRESH_LOCATION_OPTIONS: LocationOptions = {
  preferFast: true,
  preferFresh: true,
  maxCacheAgeMs: 5_000,
  requiredAccuracy: 60,
  timeoutMs: 10_000,
};

const CACHED_LOCATION_OPTIONS: LocationOptions = {
  preferFast: true,
  maxCacheAgeMs: 30_000,
  requiredAccuracy: 100,
  timeoutMs: 8_000,
};

export function useLocation(autoRequest = false) {
  const [location, setLocation] = useState<PlaceLocation | undefined>();
  const [granted, setGranted] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await resolveLocation(FRESH_LOCATION_OPTIONS);
      setGranted(result.granted);
      if (result.granted) {
        setLocation(result.location);
      }
      return result.location;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const options = autoRequest ? FRESH_LOCATION_OPTIONS : CACHED_LOCATION_OPTIONS;

    void resolveLocation(options)
      .then((result) => {
        if (!mounted) {
          return;
        }
        setGranted(result.granted);
        if (result.granted) {
          setLocation(result.location);
        }
      })
      .finally(() => {
        if (mounted) {
          setLoading(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, [autoRequest]);

  return { location, granted, loading, refresh };
}
