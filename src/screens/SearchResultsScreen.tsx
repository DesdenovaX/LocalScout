import { useMemo } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { LocalScoutMap } from "../components/map/MapView";
import { BottomSheet } from "../components/ui/BottomSheet";
import { InputField } from "../components/ui/InputField";
import { PlaceCard } from "../components/ui/PlaceCard";
import { useLocation } from "../hooks/useLocation";
import { getCategoryDisplayLabel } from "../services/categoryLabels";
import { matchesKeyword } from "../services/fuzzyMatch";
import { distanceMeters } from "../services/location";
import { getPlacesForDirectoryEntry } from "../services/directoryIndex";
import { getPlaceSearchTerms } from "../services/placeLabels";
import { buildPlaceById, getPlacesByIds } from "../services/placeIndex";
import { useCategoriesStore } from "../store/categoriesStore";
import { usePlacesStore } from "../store/placesStore";
import { useTagsStore } from "../store/tagsStore";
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
  const places = usePlacesStore((state) => state.places);
  const managedCategories = useCategoriesStore((state) => state.categories);
  const managedTags = useTagsStore((state) => state.tags);
  const placeIds = route.params.placeIds;
  const placeById = useMemo(() => buildPlaceById(places), [places]);
  const displayKeyword = categoryOnly ? getCategoryDisplayLabel(keyword, i18n.language) : keyword;
  const results = useMemo(
    () =>
      categoryOnly
        ? placeIds?.length
          ? getPlacesByIds(placeById, placeIds)
          : getPlacesForDirectoryEntry(places, keyword, managedCategories, managedTags, route.params.type)
        : places.filter((place) => matchesKeyword(keyword, getPlaceSearchTerms(place, managedCategories))),
    [categoryOnly, keyword, managedCategories, managedTags, placeById, placeIds, places, route.params.type]
  );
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
        popupBottomOffset={300}
        onDetails={(place) => navigation.navigate("PlaceDetails", { placeId: place.id, returnTo })}
      />
      <SafeAreaView pointerEvents="box-none" style={[styles.searchOverlay, { padding: spacing.md }]}>
        <InputField value={displayKeyword} editable={false} />
      </SafeAreaView>
      <BottomSheet index={0} snapPoints={["34%", "82%"]} enablePanDownToClose={false}>
        <FlatList
          data={sorted}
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
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.md }}>{t("results.empty")}</Text>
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
