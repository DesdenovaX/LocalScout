import { useCallback, useEffect, useMemo, useRef, useState, ReactNode } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  AppStateStatus,
  BackHandler,
  FlatList,
  PanResponder,
  Pressable,
  StyleSheet,
  StatusBar,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleUserRound,
  Compass,
  Layers,
  LocateFixed,
  MapPin,
  Mic,
  Search,
} from "lucide-react-native";
import { RouteProp, useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { LocalScoutMap, type MapViewport } from "../components/map/MapView";
import { BOTTOM_DOCK_BOTTOM_GAP, BOTTOM_DOCK_SIDE_INSET, BOTTOM_TAB_HEIGHT } from "../navigation/bottomDock";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { InputField } from "../components/ui/InputField";
import { useLocation } from "../hooks/useLocation";
import { useVoiceInput } from "../hooks/useVoiceInput";
import { distanceMeters } from "../services/location";
import { MAP_STYLES, MapStyleId } from "../services/mapStyles";
import { getPlaceDisplayCategoryLabels, getPlaceDisplayName } from "../services/placeLabels";
import { loadMapPlacesFromDatabase, loadNearbyPlacesFromDatabase } from "../services/placeDatabase";
import { useAppFeedbackStore } from "../store/appFeedbackStore";
import { usePlacesStore } from "../store/placesStore";
import { useTheme } from "../theme";
import { RootStackParamList, TabsParamList } from "../navigation/AppNavigator";
import { Place } from "../types/place";

const EXPLORE_RADIUS_METERS = 3000;
const HOME_OSM_ZOOM = 15.85;
const MAP_FALLBACK_PLACE_LIMIT = 1_000;

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<TabsParamList, "MapTab">>();
  const { colors, mode, typography, spacing, radius, elevation } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const [query, setQuery] = useState("");
  const [mapStyleId, setMapStyleId] = useState<MapStyleId>("osm");
  const [stylePickerOpen, setStylePickerOpen] = useState(false);
  const [exploreIndex, setExploreIndex] = useState(0);
  const [cameraRequest, setCameraRequest] = useState(0);
  const [northRequest, setNorthRequest] = useState(0);
  const feedbackMessage = useAppFeedbackStore((state) => state.message);
  const clearFeedbackMessage = useAppFeedbackStore((state) => state.clearMessage);
  const { location, granted, loading: locating, refresh } = useLocation(false);
  const places = usePlacesStore((state) => state.places);
  const searchPlaces = usePlacesStore((state) => state.searchPlaces);
  const getPlaceAsync = usePlacesStore((state) => state.getPlaceAsync);
  const [mapPlaces, setMapPlaces] = useState<Place[]>([]);
  const [nearbyPlaces, setNearbyPlaces] = useState<Place[]>([]);
  const [focusedPlace, setFocusedPlace] = useState<Place | undefined>();
  const [mapViewport, setMapViewport] = useState<MapViewport | undefined>();
  const [cameraCenter, setCameraCenter] = useState<Place["location"] | undefined>();
  const handledFocusRequest = useRef<{ placeId: string; request?: number } | undefined>(undefined);
  useEffect(() => {
    const placeId = focusedPlace?.id;
    if (!placeId) return;
    let canceled = false;
    void getPlaceAsync(placeId).then((latest) => {
      if (!canceled) setFocusedPlace((current) => current?.id === placeId ? latest : current);
    }).catch(() => undefined);
    return () => { canceled = true; };
  }, [focusedPlace?.id, getPlaceAsync, places]);
  const results = useMemo(() => (query.trim() ? mapPlaces : []), [mapPlaces, query]);
  const hasQuery = query.trim().length > 0;
  const mapCenter = cameraCenter ?? location;
  const fallbackMapPlaces = useMemo(() => places.slice(0, MAP_FALLBACK_PLACE_LIMIT), [places]);
  const mapViewportSignature = useMemo(() => (mapViewport ? getMapViewportSignature(mapViewport) : ""), [mapViewport]);
  const visibleMapPlaces = useMemo(() => {
    const source = hasQuery ? results : mapPlaces.length > 0 ? mapPlaces : fallbackMapPlaces;
    if (!focusedPlace || source.some((place) => place.id === focusedPlace.id)) {
      return source;
    }
    return [focusedPlace, ...source];
  }, [fallbackMapPlaces, focusedPlace, hasQuery, mapPlaces, results]);
  const searchVoice = useVoiceInput(
    (_items, transcript) => {
      setQuery(transcript);
    },
    { extractShoppingItems: false, silenceMs: 2_000 }
  );
  const searchVoiceIsRecording = searchVoice.isRecording;
  const searchVoiceStop = searchVoice.stop;
  const searchVoiceTranscript = searchVoice.transcript;
  useEffect(() => {
    if (searchVoiceIsRecording && searchVoiceTranscript.trim()) {
      setQuery(searchVoiceTranscript);
    }
  }, [searchVoiceIsRecording, searchVoiceTranscript]);
  useEffect(() => {
    if (hasQuery || mapViewport || fallbackMapPlaces.length === 0) {
      return;
    }
    setMapPlaces((currentPlaces) => mergeMapPlaces(fallbackMapPlaces, currentPlaces));
  }, [fallbackMapPlaces, hasQuery, mapViewport]);

  useEffect(() => {
    let cancelled = false;
    const timeout = setTimeout(() => {
      loadMapPlacesFromDatabase({ bounds: hasQuery ? undefined : mapViewport?.bounds, query })
        .then((nextPlaces) => {
          if (!cancelled) {
            setMapPlaces(nextPlaces);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setMapPlaces(query.trim() ? searchPlaces(query).slice(0, 600) : fallbackMapPlaces);
          }
        });
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
    // mapViewportSignature is the semantic dependency; bounds object identity is intentionally ignored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fallbackMapPlaces, hasQuery, mapViewportSignature, query, searchPlaces]);

  useFocusEffect(
    useCallback(() => {
      const focusPlaceId = route.params?.focusPlaceId;
      const focusLocation = route.params?.focusLocation;
      const focusRequest = route.params?.focusRequest;
      if (
        !focusPlaceId ||
        (handledFocusRequest.current?.placeId === focusPlaceId && handledFocusRequest.current.request === focusRequest)
      ) {
        return;
      }
      let cancelled = false;
      setQuery("");
      setExploreIndex(0);
      setFocusedPlace(undefined);
      if (focusLocation) {
        setCameraCenter(focusLocation);
        setCameraRequest((request) => request + 1);
        handledFocusRequest.current = { placeId: focusPlaceId, request: focusRequest };
      }
      getPlaceAsync(focusPlaceId)
        .then((place) => {
          if (!cancelled && place) {
            setFocusedPlace(place);
            if (!focusLocation) {
              setCameraCenter(place.location);
              setCameraRequest((request) => request + 1);
              handledFocusRequest.current = { placeId: focusPlaceId, request: focusRequest };
            }
          }
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, [getPlaceAsync, route.params?.focusPlaceId, route.params?.focusLocation, route.params?.focusRequest])
  );

  useEffect(() => {
    if (!location) {
      setNearbyPlaces([]);
      return;
    }
    let cancelled = false;
    loadNearbyPlacesFromDatabase(location, EXPLORE_RADIUS_METERS, 8)
      .then((nextPlaces) => {
        if (!cancelled) {
          setNearbyPlaces(nextPlaces);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNearbyPlaces(
            [...places]
              .filter((place) => distanceMeters(location, place.location) <= EXPLORE_RADIUS_METERS)
              .sort((a, b) => distanceMeters(location, a.location) - distanceMeters(location, b.location))
              .slice(0, 8)
          );
        }
      });
    return () => {
      cancelled = true;
    };
    // Coordinates avoid reloading nearby places when only the location object identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location?.latitude, location?.longitude, places]);
  const exploreOpen = exploreIndex > 0;
  const isRtl = i18n.dir() === "rtl";
  const collapsedExploreHeight = 56;
  const expandedExploreHeight = Math.round(Math.min(Math.max(windowHeight * 0.2, 188), 224));
  const explorePanelHeight = exploreOpen ? expandedExploreHeight : collapsedExploreHeight;
  const explorePanelBottom = insets.bottom + BOTTOM_DOCK_BOTTOM_GAP + BOTTOM_TAB_HEIGHT - 1;
  const exploreHeightAnim = useRef(new Animated.Value(collapsedExploreHeight)).current;
  useEffect(() => {
    Animated.spring(exploreHeightAnim, {
      toValue: explorePanelHeight,
      damping: 20,
      stiffness: 185,
      mass: 0.82,
      useNativeDriver: false,
    }).start();
  }, [exploreHeightAnim, explorePanelHeight]);
  const explorePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dy) > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.15,
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          Math.abs(gesture.dy) > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.15,
        onPanResponderRelease: (_event, gesture) => {
          if (Math.abs(gesture.dy) < 6 && Math.abs(gesture.dx) < 6) {
            setExploreIndex((index) => (index > 0 ? 0 : 1));
            return;
          }
          if (gesture.dy < -10 || gesture.vy < -0.25) {
            setExploreIndex(1);
            return;
          }
          if (gesture.dy > 10 || gesture.vy > 0.25) {
            setExploreIndex(0);
          }
        },
      }),
    []
  );

  const locateMe = useCallback(async () => {
    const nextLocation = await refresh();
    const resolvedLocation = nextLocation ?? location;
    if (resolvedLocation) {
      setCameraCenter(resolvedLocation);
      setCameraRequest((request) => request + 1);
    }
  }, [location, refresh]);

  const handleMapViewportChange = useCallback((nextViewport: MapViewport) => {
    setMapViewport((currentViewport) => {
      if (currentViewport && getMapViewportSignature(currentViewport) === getMapViewportSignature(nextViewport)) {
        return currentViewport;
      }
      return nextViewport;
    });
  }, []);

  const resetNorth = () => {
    setNorthRequest((request) => request + 1);
  };

  useEffect(() => {
    if (!feedbackMessage) {
      return undefined;
    }
    const timeout = setTimeout(clearFeedbackMessage, 3200);
    return () => clearTimeout(timeout);
  }, [clearFeedbackMessage, feedbackMessage]);

  useEffect(() => {
    if (exploreOpen) {
      setStylePickerOpen(false);
    }
  }, [exploreOpen]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState: AppStateStatus) => {
      if (nextAppState === "active") {
        void locateMe();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [locateMe]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        if (searchVoiceIsRecording) {
          searchVoiceStop();
          return true;
        }
        if (stylePickerOpen) {
          setStylePickerOpen(false);
          return true;
        }
        if (exploreIndex > 0) {
          setExploreIndex(0);
          return true;
        }
        if (query.trim()) {
          setQuery("");
          return true;
        }
        return false;
      });
      return () => subscription.remove();
    }, [exploreIndex, query, searchVoiceIsRecording, searchVoiceStop, stylePickerOpen])
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <StatusBar translucent backgroundColor="transparent" barStyle={mode === "dark" ? "light-content" : "dark-content"} />
      <View style={styles.mapFrame}>
        <LocalScoutMap
          center={mapCenter}
          distanceOrigin={location}
          places={visibleMapPlaces}
          selectedPlaceId={focusedPlace?.id}
          styleId={mapStyleId}
          zoom={mapStyleId === "osm" ? HOME_OSM_ZOOM : undefined}
          cameraRequest={cameraRequest}
          northRequest={northRequest}
          cameraPadding={exploreOpen ? { bottom: explorePanelHeight + explorePanelBottom } : undefined}
          popupBottomOffset={exploreOpen ? explorePanelHeight + explorePanelBottom + 16 : insets.bottom + 170}
          onDismissPlace={() => setFocusedPlace(undefined)}
          onSelectPlace={setFocusedPlace}
          onDetails={(place) => navigation.navigate("PlaceDetails", { placeId: place.id, returnTo: "MapTab" })}
          onAddPinnedPlace={(pinnedLocation) => navigation.navigate("Tabs", {
            screen: "AddPlace",
            params: { placeId: undefined, pinnedLocation, manualRequest: Date.now(), verificationRequest: undefined, returnTo: "MapTab" },
          })}
          onViewportChange={handleMapViewportChange}
        />
      </View>
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: mode === "dark" ? "rgba(7, 6, 17, 0.18)" : "rgba(255, 255, 255, 0.10)" }]}
      />
      <SafeAreaView pointerEvents="box-none" style={[styles.overlay, { elevation: 20 }]}>
        <View style={[styles.brandHeader, { direction: "ltr", flexDirection: "row" }]}>
          <View style={[styles.brandCopy, { alignItems: "flex-start" }]}>
            <Text
              allowFontScaling={false}
              style={[
                styles.brandWord,
                { color: colors.primary, fontFamily: font.bold, fontSize: 21, width: 320, writingDirection: "ltr", textAlign: "left" },
              ]}
            >
              <Text style={{ color: colors.text }}>Local</Text>
              Scout
            </Text>
          </View>
          <IconButton
            accessibilityLabel={t("tabs.profile")}
            icon={<CircleUserRound size={21} strokeWidth={2.1} />}
            onPress={() => navigation.navigate("Tabs", { screen: "Profile" })}
            radius={14}
            size={36}
          />
        </View>
        <InputField
          value={query}
          onChangeText={setQuery}
          placeholder={t("common.search")}
          left={<Search size={18} color={colors.textMuted} strokeWidth={2.3} />}
          right={
            <SearchVoiceButton
              active={searchVoice.isRecording}
              accessibilityLabel={t("home.voiceSearch")}
              onPress={() => {
                searchVoice.toggle("ar-EG");
              }}
            />
          }
          wrapperStyle={[
            styles.homeSearch,
            {
              backgroundColor: mode === "dark" ? "rgba(25, 18, 51, 0.96)" : colors.surfaceGlassStrong,
              borderColor: mode === "dark" ? "rgba(196, 151, 255, 0.30)" : colors.glassBorder,
              flexDirection: isRtl ? "row-reverse" : "row",
              shadowColor: colors.glow,
            },
            elevation.raised,
          ]}
          style={styles.homeSearchText}
        />
        {!exploreOpen ? (
          <View style={[styles.mapFloatingControls, { gap: spacing.sm }]}>
            <MapControlButton
              accessibilityLabel={t("home.locateMe")}
              disabled={locating}
              icon={
                locating ? (
                  <ActivityIndicator color={colors.textInverse} />
                ) : (
                  <LocateFixed size={22} color={colors.textInverse} strokeWidth={2.4} />
                )
              }
              onPress={locateMe}
            />
            <MapControlButton
              accessibilityLabel={t("home.resetNorth")}
              icon={<Compass size={22} color={colors.textInverse} strokeWidth={2.4} />}
              onPress={resetNorth}
            />
            <MapControlButton
              accessibilityLabel={t("mapStyles.openPicker")}
              icon={<Layers size={22} color={colors.textInverse} strokeWidth={2.4} />}
              onPress={() => setStylePickerOpen((open) => !open)}
            />
          </View>
        ) : null}
        {stylePickerOpen ? (
          <View
            style={[
              styles.controlsMenu,
              {
                backgroundColor: colors.surfaceGlassStrong,
                borderColor: colors.glassBorder,
                borderRadius: radius.lg,
                shadowColor: colors.shadow,
                padding: spacing.sm,
                gap: spacing.sm,
              },
              elevation.glass,
            ]}
          >
            <View style={[styles.controlsMenuHeader, { gap: spacing.sm }]}>
              <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm }}>{t("mapStyles.title")}</Text>
            </View>
            <View
              style={[
                styles.menuStylePicker,
                {
                  borderColor: colors.separator,
                  paddingTop: spacing.sm,
                  gap: spacing.sm,
                },
              ]}
            >
              <View style={[styles.styleGrid, { gap: spacing.sm }]}>
                {MAP_STYLES.map((style) => (
                  <StylePreviewCard
                    key={style.id}
                    selected={style.id === mapStyleId}
                    styleId={style.id}
                    onPress={() => {
                      setMapStyleId(style.id);
                      setStylePickerOpen(false);
                    }}
                  />
                ))}
              </View>
            </View>
          </View>
        ) : null}
        {!granted ? (
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.elevated,
                borderColor: colors.glassBorder,
                borderRadius: radius.lg,
                padding: spacing.md,
                gap: spacing.md,
                shadowColor: colors.shadow,
              },
              elevation.glass,
            ]}
          >
            <Text
              maxFontSizeMultiplier={1}
              style={{ backgroundColor: "transparent", color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}
            >
              {t("permissions.locationTitle")}
            </Text>
            <Text
              maxFontSizeMultiplier={1}
              style={{
                backgroundColor: "transparent",
                color: colors.textMuted,
                fontFamily: font.regular,
                fontSize: typography.size.sm,
                lineHeight: 22,
              }}
            >
              {t("permissions.locationBody")}
            </Text>
            <Button title={t("home.requestLocation")} onPress={locateMe} style={styles.locationPermissionButton} compact />
          </View>
        ) : hasQuery && results.length === 0 ? (
          <EmptyMessage message={t("home.noResults")} />
        ) : null}
        {feedbackMessage ? <SuccessMessage message={feedbackMessage} /> : null}
      </SafeAreaView>
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.explorePanel,
          {
            height: exploreHeightAnim,
            bottom: explorePanelBottom,
            left: BOTTOM_DOCK_SIDE_INSET,
            right: BOTTOM_DOCK_SIDE_INSET,
            backgroundColor: mode === "light" ? "rgba(255, 255, 255, 0.92)" : "rgba(20, 14, 42, 0.92)",
            borderColor: mode === "light" ? "rgba(124, 58, 237, 0.16)" : "rgba(216, 184, 255, 0.22)",
            shadowColor: colors.glow,
          },
          elevation.glass,
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={
            mode === "dark"
              ? ["rgba(45, 31, 80, 0.94)", "rgba(16, 11, 35, 0.96)"]
              : ["rgba(255, 255, 255, 0.96)", "rgba(246, 240, 255, 0.94)"]
          }
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View
          pointerEvents="none"
          style={[
            styles.explorePanelHighlight,
            { backgroundColor: mode === "dark" ? "rgba(255, 255, 255, 0.12)" : "rgba(255, 255, 255, 0.82)" },
          ]}
        />
        <View
          style={[
            styles.exploreContent,
            {
              paddingHorizontal: spacing.md,
              paddingTop: exploreOpen ? spacing.sm : 0,
              paddingBottom: exploreOpen ? spacing.sm : 0,
              gap: exploreOpen ? spacing.xs : 0,
            },
          ]}
        >
          <View style={styles.exploreHeader} {...explorePanResponder.panHandlers}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("home.exploreTitle")}
              hitSlop={10}
              onPress={() => setExploreIndex((index) => (index > 0 ? 0 : 1))}
              style={({ pressed }) => [
                styles.exploreTitleButton,
                { flexDirection: isRtl ? "row-reverse" : "row" },
                pressed && styles.exploreTitleButtonPressed,
              ]}
            >
              <View style={[styles.exploreIcon, { backgroundColor: colors.primaryGlass }]}>
                <MapPin size={16} color={colors.primary} strokeWidth={2.4} />
              </View>
              <View style={styles.exploreTitleText}>
                <Text
                  maxFontSizeMultiplier={1}
                  numberOfLines={1}
                  style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm }}
                >
                  {t("home.exploreTitle")}
                </Text>
                {exploreOpen ? (
                  <Text
                    maxFontSizeMultiplier={1}
                    numberOfLines={2}
                    style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}
                  >
                    {nearbyPlaces.length > 0 ? t("home.nearbySaved") : t("home.exploreSubtitle")}
                  </Text>
                ) : null}
              </View>
              {exploreOpen ? (
                <ChevronDown size={17} color={colors.primary} strokeWidth={2.4} />
              ) : (
                <ChevronUp size={17} color={colors.primary} strokeWidth={2.4} />
              )}
            </Pressable>
          </View>
          {exploreOpen ? (
            <>
              {nearbyPlaces.length === 0 ? (
                <Text maxFontSizeMultiplier={1} style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm }}>
                  {t("home.noNearbySaved")}
                </Text>
              ) : (
                <FlatList
                  data={nearbyPlaces}
                  horizontal
                  keyExtractor={(place) => place.id}
                  renderItem={({ item }) => (
                    <ExplorePlaceCard
                      distance={location ? distanceMeters(location, item.location) : undefined}
                      place={item}
                      onPress={() => navigation.navigate("PlaceDetails", { placeId: item.id, returnTo: "MapTab" })}
                    />
                  )}
                  showsHorizontalScrollIndicator={false}
                  style={styles.exploreList}
                  contentContainerStyle={{ gap: spacing.sm, paddingRight: spacing.lg }}
                  keyboardShouldPersistTaps="handled"
                />
              )}
            </>
          ) : null}
        </View>
      </Animated.View>
    </View>
  );
}

function SearchVoiceButton({ accessibilityLabel, active, onPress }: { accessibilityLabel: string; active: boolean; onPress: () => void }) {
  return (
    <IconButton
      accessibilityLabel={accessibilityLabel}
      icon={<Mic size={17} strokeWidth={active ? 2.7 : 2.4} />}
      onPress={onPress}
      radius={13}
      size={38}
    />
  );
}

function MapControlButton({
  accessibilityLabel,
  disabled,
  icon,
  onPress,
}: {
  accessibilityLabel: string;
  disabled?: boolean;
  icon: ReactNode;
  onPress: () => void;
}) {
  return <IconButton accessibilityLabel={accessibilityLabel} disabled={disabled} icon={icon} onPress={onPress} radius={14} size={40} />;
}

function StylePreviewCard({ onPress, selected, styleId }: { onPress: () => void; selected: boolean; styleId: MapStyleId }) {
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const { t, i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const style = MAP_STYLES.find((candidate) => candidate.id === styleId) ?? MAP_STYLES[0];

  return (
    <Pressable
      accessibilityLabel={t(style.titleKey)}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.styleCard,
        {
          borderColor: selected ? colors.primary : colors.glassBorder,
          backgroundColor: selected ? colors.primaryGlass : colors.surfaceGlass,
          borderRadius: radius.md,
          shadowColor: colors.shadow,
          opacity: pressed ? 0.78 : 1,
          padding: spacing.sm,
          gap: spacing.sm,
        },
        elevation.soft,
      ]}
    >
      <View style={[styles.stylePreview, { backgroundColor: style.previewColors[0] }]}>
        <View style={[styles.previewBlockLarge, { backgroundColor: style.previewColors[1] }]} />
        <View style={[styles.previewBlockSmall, { backgroundColor: style.previewColors[2] }]} />
        <View style={[styles.previewRoadPrimary, { backgroundColor: style.previewRoad }]} />
        <View style={[styles.previewRoadSecondary, { backgroundColor: style.previewRoad }]} />
      </View>
      <View style={styles.styleCardText}>
        <View style={styles.styleTitleRow}>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={{ color: colors.text, flex: 1, fontFamily: font.semiBold, fontSize: typography.size.sm }}
          >
            {t(style.titleKey)}
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}> {style.previewLabel}</Text>
          </Text>
          {selected ? <CheckCircle2 size={18} color={colors.primary} style={styles.styleCheck} /> : null}
        </View>
        <Text
          numberOfLines={1}
          style={{
            color: colors.textMuted,
            fontFamily: font.regular,
            fontSize: 10.5,
            lineHeight: 13,
            textAlign: i18n.language === "ar" ? "right" : "left",
          }}
        >
          {t(style.descriptionKey)}
        </Text>
      </View>
    </Pressable>
  );
}

function ExplorePlaceCard({ distance, onPress, place }: { distance?: number; onPress: () => void; place: Place }) {
  const { colors, typography, spacing, radius, elevation, elevation3d } = useTheme();
  const { t, i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const title = getPlaceDisplayName(place, t("directory.unnamedPlace"));
  const categories = getPlaceDisplayCategoryLabels(place, i18n.language, 1);
  const distanceLabel =
    typeof distance === "number"
      ? distance >= 1000
        ? `${(distance / 1000).toFixed(1)} km`
        : `${Math.round(distance)} m`
      : t("add.location");

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.explorePlaceCard,
        {
          backgroundColor: colors.surfaceGlass,
          borderColor: colors.glassBorder,
          borderRadius: radius.md,
          shadowColor: colors.shadow,
          opacity: pressed ? 0.82 : 1,
          shadowOpacity: pressed ? 0.05 : elevation3d.resting.shadowOpacity,
          shadowRadius: pressed ? 8 : elevation3d.resting.shadowRadius,
        },
        elevation.soft,
      ]}
    >
      {place.photos[0] ? (
        <Image source={{ uri: place.photos[0] }} style={styles.explorePhoto} transition={200} />
      ) : (
        <View style={[styles.explorePhoto, { backgroundColor: colors.elevatedGlass }]} />
      )}
      <View style={[styles.explorePlaceText, { padding: spacing.xs, gap: 2 }]}>
        <Text numberOfLines={1} style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm }}>
          {title}
        </Text>
        {categories[0] ? (
          <Text numberOfLines={1} style={{ color: colors.primary, fontFamily: font.medium, fontSize: 13 }}>
            {categories[0]}
          </Text>
        ) : null}
        <View style={[styles.exploreDistanceRow, { gap: spacing.xs }]}>
          <MapPin size={12} color={colors.textMuted} />
          <Text numberOfLines={1} style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: 12 }}>
            {distanceLabel}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function EmptyMessage({ message }: { message: string }) {
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const { i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar.regular : typography.fonts.en.regular;
  return (
    <View
      style={[
        styles.message,
        {
          backgroundColor: colors.surfaceGlassStrong,
          borderColor: colors.glassBorder,
          borderRadius: radius.md,
          padding: spacing.md,
          shadowColor: colors.shadow,
        },
        elevation.soft,
      ]}
    >
      <Text style={{ color: colors.textMuted, fontFamily: font, fontSize: typography.size.sm }}>{message}</Text>
    </View>
  );
}

function SuccessMessage({ message }: { message: string }) {
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const { i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar.medium : typography.fonts.en.medium;
  return (
    <View
      style={[
        styles.successMessage,
        {
          backgroundColor: colors.primaryGlass,
          borderColor: colors.primary,
          borderRadius: radius.md,
          padding: spacing.sm,
          shadowColor: colors.glow,
        },
        elevation.soft,
      ]}
    >
      <Text style={{ color: colors.primary, fontFamily: font, fontSize: typography.size.sm }}>{message}</Text>
    </View>
  );
}

function mergeMapPlaces(priorityPlaces: Place[], currentPlaces: Place[]) {
  if (priorityPlaces.length === 0) {
    return currentPlaces;
  }
  const byId = new Map<string, Place>();
  priorityPlaces.forEach((place) => byId.set(place.id, place));
  currentPlaces.forEach((place) => {
    if (!byId.has(place.id)) {
      byId.set(place.id, place);
    }
  });
  const merged = Array.from(byId.values());
  if (merged.length === currentPlaces.length && merged.every((place, index) => place.id === currentPlaces[index]?.id)) {
    return currentPlaces;
  }
  return merged;
}

function getMapViewportSignature(viewport: MapViewport) {
  const { bounds, zoom } = viewport;
  return [
    Math.round(bounds.west * 1000),
    Math.round(bounds.south * 1000),
    Math.round(bounds.east * 1000),
    Math.round(bounds.north * 1000),
    Math.round(zoom * 10),
  ].join(":");
}

const styles = StyleSheet.create({
  mapFrame: {
    flex: 1,
    marginTop: 120,
    marginHorizontal: 6,
    marginBottom: 0,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(124, 58, 237, 0.20)",
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 16,
    gap: 10,
  },
  brandHeader: {
    minHeight: 40,
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  brandTitleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    flexShrink: 1,
    minWidth: 0,
  },
  brandWord: {
    flexShrink: 0,
    lineHeight: 28,
  },
  card: {
    borderWidth: 1,
  },
  locationPermissionButton: {
    minHeight: 46,
    width: "100%",
  },
  message: {
    borderWidth: 1,
  },
  controlsMenu: {
    position: "absolute",
    top: 150,
    left: 16,
    right: 64,
    borderWidth: 1,
    zIndex: 42,
  },
  controlsMenuHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  mapFloatingControls: {
    position: "absolute",
    top: 150,
    right: 16,
    flexDirection: "column",
    alignItems: "center",
    zIndex: 40,
  },
  menuStylePicker: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  explorePanel: {
    position: "absolute",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderBottomWidth: 0,
    borderWidth: 1,
    overflow: "hidden",
    zIndex: 35,
    elevation: 14,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 28,
  },
  styleGrid: {
    flexDirection: "column",
  },
  styleCard: {
    width: "100%",
    borderWidth: 2,
    flexDirection: "column",
    alignItems: "stretch",
  },
  styleTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  stylePreview: {
    width: "100%",
    height: 72,
    borderRadius: 10,
    overflow: "hidden",
  },
  styleCardText: {
    width: "100%",
    gap: 2,
  },
  styleCheck: {
    flexShrink: 0,
  },
  previewBlockLarge: {
    position: "absolute",
    left: -18,
    bottom: -18,
    width: 86,
    height: 58,
    borderRadius: 18,
    transform: [{ rotate: "-18deg" }],
  },
  previewBlockSmall: {
    position: "absolute",
    right: -14,
    top: -8,
    width: 72,
    height: 42,
    borderRadius: 14,
    transform: [{ rotate: "15deg" }],
  },
  previewRoadPrimary: {
    position: "absolute",
    left: -10,
    right: -10,
    top: 31,
    height: 9,
    transform: [{ rotate: "-14deg" }],
  },
  previewRoadSecondary: {
    position: "absolute",
    left: 56,
    top: -8,
    width: 9,
    height: 88,
    transform: [{ rotate: "25deg" }],
  },
  previewLabel: {
    position: "absolute",
    right: 8,
    bottom: 8,
    minWidth: 30,
    borderRadius: 4,
    overflow: "hidden",
    paddingHorizontal: 4,
    paddingVertical: 1,
    fontSize: 10,
    lineHeight: 13,
    textAlign: "center",
  },
  successMessage: {
    borderWidth: 1,
  },
  homeSearch: {
    minHeight: 46,
    paddingLeft: 14,
    paddingRight: 9,
    borderWidth: 1,
  },
  homeSearchText: {
    minHeight: 40,
    fontSize: 15,
  },
  exploreContent: {
    flex: 1,
  },
  explorePanelHighlight: {
    position: "absolute",
    top: 0,
    left: 18,
    right: 18,
    height: 1,
    borderRadius: 999,
  },
  exploreHeader: {
    flexShrink: 0,
    minHeight: 54,
    justifyContent: "center",
  },
  exploreTitleButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  exploreTitleButtonPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },
  exploreIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  exploreTitleText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  explorePlaceCard: {
    width: 120,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
  },
  explorePhoto: {
    width: "100%",
    height: 48,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  explorePlaceText: {
    minHeight: 52,
  },
  exploreList: {
    flexGrow: 0,
  },
  exploreDistanceRow: {
    flexDirection: "row",
    alignItems: "center",
  },
});
