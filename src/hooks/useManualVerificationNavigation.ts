import { useEffect, useRef, useState } from "react";
import { useNavigationContainerRef } from "@react-navigation/native";
import * as Notifications from "expo-notifications";
import type { RootStackParamList } from "../navigation/AppNavigator";
import { getManualVerificationPlaceId } from "../services/manualPlaces";
import { getDataGeneration, isDataGenerationCurrent } from "../services/dataMaintenance";
import { usePlacesStore } from "../store/placesStore";

export function useManualVerificationNavigation() {
  const navigationRef = useNavigationContainerRef<RootStackParamList>();
  const [ready, setReady] = useState(false);
  const [response, setResponse] = useState<Notifications.NotificationResponse | null>(null);
  const handled = useRef(new Set<string>());

  useEffect(() => {
    let active = true;
    let received = false;
    const subscription = Notifications.addNotificationResponseReceivedListener((next) => {
      received = true;
      setResponse(next);
    });
    void Notifications.getLastNotificationResponseAsync().then((last) => {
      if (active && !received) setResponse(last);
    }).catch(() => undefined);
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    if (!ready || !response || !navigationRef.isReady()) return;
    const request = response.notification.request;
    const placeId = getManualVerificationPlaceId(request.content.data);
    if (!placeId || handled.current.has(request.identifier)) return;
    let canceled = false;
    const generation = getDataGeneration();
    void usePlacesStore.getState().getPlaceAsync(placeId).then((place) => {
      if (canceled || !isDataGenerationCurrent(generation)) return;
      handled.current.add(request.identifier);
      if (place?.needsPhotoVerification) {
        navigationRef.navigate("Tabs", {
          screen: "AddPlace",
          params: { placeId, verificationRequest: request.identifier, pinnedLocation: undefined, manualRequest: undefined, returnTo: "MapTab" },
        });
      } else if (place) {
        navigationRef.navigate("PlaceDetails", { placeId, returnTo: "MapTab" });
      }
      void Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
    }).catch(() => undefined);
    return () => { canceled = true; };
  }, [navigationRef, ready, response]);

  return { navigationRef, onReady: () => setReady(true) };
}
