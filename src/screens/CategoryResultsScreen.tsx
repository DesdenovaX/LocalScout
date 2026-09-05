import { useMemo } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, Map } from "lucide-react-native";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { PlaceCard } from "../components/ui/PlaceCard";
import { getCategoryDisplayLabel } from "../services/categoryLabels";
import { getPlacesForDirectoryEntry } from "../services/directoryIndex";
import { buildPlaceById, getPlacesByIds } from "../services/placeIndex";
import { useCategoriesStore } from "../store/categoriesStore";
import { usePlacesStore } from "../store/placesStore";
import { useTagsStore } from "../store/tagsStore";
import { useTheme } from "../theme";
import { RootStackParamList } from "../navigation/AppNavigator";

type Props = NativeStackScreenProps<RootStackParamList, "CategoryResults">;

export function CategoryResultsScreen({ route, navigation }: Props) {
  const { keyword, placeIds, type } = route.params;
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing } = useTheme();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const textAlign = i18n.language === "ar" ? "right" : "left";
  const isArabic = i18n.language === "ar";
  const places = usePlacesStore((state) => state.places);
  const managedCategories = useCategoriesStore((state) => state.categories);
  const managedTags = useTagsStore((state) => state.tags);
  const title = getCategoryDisplayLabel(keyword, i18n.language);
  const placeById = useMemo(() => buildPlaceById(places), [places]);
  const results = useMemo(() => {
    const source = placeIds?.length
      ? getPlacesByIds(placeById, placeIds)
      : getPlacesForDirectoryEntry(places, keyword, managedCategories, managedTags, type);
    return source.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [keyword, managedCategories, managedTags, placeById, placeIds, places, type]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <FlatList
        data={results}
        keyExtractor={(place) => place.id}
        renderItem={({ item }) => (
          <PlaceCard place={item} onPress={() => navigation.navigate("PlaceDetails", { placeId: item.id, returnTo: "Directory" })} />
        )}
        keyboardShouldPersistTaps="handled"
        removeClippedSubviews
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
        contentContainerStyle={[styles.content, { padding: spacing.md, gap: spacing.md }]}
        ListHeaderComponent={
          <View style={[styles.header, { gap: spacing.md }]}>
            <View style={[styles.titleRow, { gap: spacing.sm }]}>
              <IconButton
                accessibilityLabel={t("common.cancel")}
                icon={isArabic ? <ArrowRight size={22} /> : <ArrowLeft size={22} />}
                onPress={() => navigation.goBack()}
                size={46}
                radius={23}
              />
              <View style={styles.titleText}>
                <Text numberOfLines={1} style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.xl, textAlign }}>
                  {title}
                </Text>
                <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm, textAlign }}>
                  {t("categoryResults.count", { count: results.length })}
                </Text>
              </View>
            </View>
            <Button
              title={t("categoryResults.showOnMap")}
              onPress={() => navigation.navigate("SearchResults", { keyword, mode: "category", type, placeIds, returnTo: "Directory" })}
              icon={<Map size={18} color={colors.primary} />}
              style={styles.mapButton}
            />
          </View>
        }
        ListEmptyComponent={
          <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.md, textAlign }}>
            {t("categoryResults.empty")}
          </Text>
        }
        ListFooterComponent={<View style={styles.footer} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingBottom: 120,
  },
  header: {
    paddingBottom: 4,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  titleText: {
    flex: 1,
    minWidth: 0,
  },

  mapButton: {
    alignSelf: "flex-start",
  },
  footer: {
    height: 24,
  },
});
