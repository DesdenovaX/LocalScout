import { Place } from "../types/place";
import { getPlaceFromDatabase, queryDirectoryPlacesFromDatabase } from "../services/placeDatabase";
import { useMemo, useState, useEffect, useCallback, useRef } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { LocalScoutMap } from "../components/map/MapView";
import { BottomSheet } from "../components/ui/BottomSheet";
import { InputField } from "../components/ui/InputField";
import { PlaceCard } from "../components/ui/PlaceCard";
import { useLocation } from "../hooks/useLocation";
import { getCategoryDisplayLabel } from "../services/categoryLabels";
import { distanceMeters } from "../services/location";
import { usePlacesStore } from "../store/placesStore";
import { useTheme } from "../theme";
import { RootStackParamList } from "../navigation/AppNavigator";

type Props = NativeStackScreenProps<RootStackParamList, "SearchResults">;

export function SearchResultsScreen({ route, navigation }: Props) {
  const { keyword } = route.params;
  const categoryOnly = route.params.mode === "category";
  const returnTo = route.params.returnTo ?? (categoryOnly ? "Directory" : "MapTab");
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing } = useTheme();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const { location } = useLocation(true);
  const revision = usePlacesStore((state) => state.places);
  const placeIds = route.params.placeIds;
  const entryType = route.params.type;
  const displayKeyword = categoryOnly ? getCategoryDisplayLabel(keyword, i18n.language) : keyword;
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const offset = useRef(0);
  const fetchPage = useCallback(
    async (pageOffset: number) => {
      if (placeIds?.length) {
        const rows = await Promise.all(placeIds.slice(pageOffset, pageOffset + 100).map(getPlaceFromDatabase));
        return { rows: rows.filter((place): place is Place => Boolean(place)), more: pageOffset + 100 < placeIds.length };
      }
      const rows = await queryDirectoryPlacesFromDatabase({
        ...(categoryOnly ? (entryType === "tag" ? { tags: [keyword] } : { category: keyword }) : { query: keyword }),
        limit: 100,
        offset: pageOffset,
      });
      return { rows, more: rows.length === 100 };
    },
    [categoryOnly, entryType, keyword, placeIds]
  );
  const loadPage = useCallback(
    async (requestGeneration: number, pageOffset: number) => {
      inFlight.current = true;
      setLoading(true);
      setLoadError(false);
      try {
        const page = await fetchPage(pageOffset);
        if (generation.current !== requestGeneration) return;
        setResults((previous) => {
          const byId = new Map((pageOffset ? previous : []).map((place) => [place.id, place]));
          for (const place of page.rows) byId.set(place.id, place);
          return [...byId.values()];
        });
        offset.current = pageOffset + 100;
        setHasMore(page.more);
      } catch {
        if (generation.current === requestGeneration) setLoadError(true);
      } finally {
        if (generation.current === requestGeneration) {
          inFlight.current = false;
          setLoading(false);
        }
      }
    },
    [fetchPage]
  );
  useEffect(() => {
    const current = ++generation.current;
    offset.current = 0;
    queueMicrotask(() => {
      if (generation.current !== current) return;
      setResults([]);
      setHasMore(true);
    });
    void loadPage(current, 0);
    return () => {
      generation.current += 1;
    };
  }, [loadPage, revision]);
  const loadMore = () => {
    if (!inFlight.current && hasMore) void loadPage(generation.current, offset.current);
  };
  const sorted = useMemo(() => {
    if (!location) {
      return results;
    }
    // Compute each distance exactly once (audit P2): the old comparator
    // recomputed distanceMeters on EVERY comparison — O(n log n) haversine
    // calls per location update.
    return results
      .map((place) => ({ place, distance: distanceMeters(location, place.location) }))
      .sort((a, b) => a.distance - b.distance)
      .map((decorated) => decorated.place);
  }, [results, location]);
  const mapCenter = sorted[0]?.location ?? location;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <LocalScoutMap
        center={mapCenter}
        places={sorted}
        followCenter
        popupBottomOffset={300}
        onDetails={(place) => navigation.navigate("PlaceDetails", { placeId: place.id, returnTo })}
      />
      <SafeAreaView pointerEvents="box-none" style={[styles.searchOverlay, { padding: spacing.md }]}>
        <InputField value={displayKeyword} editable={false} />
      </SafeAreaView>
      <BottomSheet index={0} snapPoints={["34%", "82%"]} enablePanDownToClose={false}>
        <FlatList
          data={sorted}
          onEndReached={loadMore}
          onEndReachedThreshold={0.5}
          refreshing={loading}
          onRefresh={() => {
            void loadPage(++generation.current, 0);
          }}
          ListFooterComponent={loading ? <ActivityIndicator /> : null}
          keyExtractor={(place) => place.id}
          renderItem={({ item }) => (
            <PlaceCard
              place={item}
              distance={location ? distanceMeters(location, item.location) : undefined}
              onPress={() => navigation.navigate("PlaceDetails", { placeId: item.id, returnTo })}
            />
          )}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          updateCellsBatchingPeriod={40}
          windowSize={7}
          removeClippedSubviews
          contentContainerStyle={[styles.content, { padding: spacing.md, gap: spacing.md }]}
          ListHeaderComponent={
            <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.lg }}>{t("results.list")}</Text>
          }
          ListEmptyComponent={
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.md }}>
              {loadError ? t("backup.error") : loading ? "" : t("results.empty")}
            </Text>
          }
        />
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  searchOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    left: 0,
  },
  content: {
    paddingBottom: 80,
  },
});
