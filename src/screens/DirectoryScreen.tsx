import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import { CheckCircle, ChevronLeft, ChevronRight, Clock, Filter, Flame, Leaf, MapPin, Search, Store, Tag, X } from "lucide-react-native";
import { Button, getButtonPalette } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { MixedLanguageText } from "../components/ui/MixedLanguageText";
import { useDevRenderTimer } from "../hooks/useDevRenderTimer";
import { DirectoryEntry, getCachedDirectoryEntries } from "../services/directoryIndex";
import { getCategoryIcon } from "../services/categoryIcons";
import { getCategoryBilingualLabel, getCategoryBilingualParts, getCategoryDisplayLabel } from "../services/categoryLabels";
import { translateTermsAndCache } from "../services/termTranslations";
import { getPlaceDisplayName, getPlaceSearchTerms } from "../services/placeLabels";
import { getTermCompactIdentityKey } from "../services/termFormatting";
import { countPlacesInDatabase, loadDirectoryEntriesFromPlaceDatabase, queryDirectoryPlacesFromDatabase } from "../services/placeDatabase";
import { useCategoriesStore } from "../store/categoriesStore";
import { usePlacesStore } from "../store/placesStore";
import { useTagsStore } from "../store/tagsStore";
import { useTheme } from "../theme";
import { RootStackParamList, TabsParamList } from "../navigation/AppNavigator";
import { Place } from "../types/place";

type IconTone = {
  background: string;
  foreground: string;
};

export function getTagIcon(label: string) {
  const norm = label.toLowerCase().trim();
  if (hasAny(norm, ["tobacco", "smoke", "vape", "تبغ", "سجائر", "شيشة"])) return Flame;
  if (hasAny(norm, ["spices", "spicy", "توابل", "بهارات", "حار"])) return Flame;
  if (hasAny(norm, ["24", "hours", "ساعة"])) return Clock;
  if (hasAny(norm, ["halal", "حلال"])) return CheckCircle;
  if (hasAny(norm, ["organic", "nature", "green", "vegan", "عضوي", "طبيعي"])) return Leaf;
  return Tag;
}

export function DirectoryScreen() {
  const insets = useSafeAreaInsets();
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<TabsParamList, "Directory">>();
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const textAlign = i18n.language === "ar" ? "right" : "left";
  const isArabic = i18n.language === "ar";
  const [query, setQuery] = useState("");
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>();
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedLetter, setSelectedLetter] = useState<string | undefined>();
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [tempCategory, setTempCategory] = useState<string | undefined>();
  const [tempTags, setTempTags] = useState<string[]>([]);

  const places = usePlacesStore((state) => state.places);
  const totalPlaceCount = usePlacesStore((state) => state.totalCount);
  const managedCategories = useCategoriesStore((state) => state.categories);
  const managedTags = useTagsStore((state) => state.tags);
  const categoryFilterParam = route.params?.categoryFilter;
  const [directoryEntries, setDirectoryEntries] = useState<DirectoryEntry[]>([]);
  const [filteredPlaces, setFilteredPlaces] = useState<Place[]>([]);
  const [placeCount, setPlaceCount] = useState(totalPlaceCount || places.length);
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryHasMore, setDirectoryHasMore] = useState(false);
  const [directoryLoadingMore, setDirectoryLoadingMore] = useState(false);
  const directorySignature = useMemo(
    () => `${i18n.language}:${places.length}:${totalPlaceCount}:${managedCategories.join("|")}:${managedTags.join("|")}`,
    [i18n.language, managedCategories, managedTags, places.length, totalPlaceCount]
  );

  // CR-19: key page requests to a filter generation; stale-generation page
  // results are discarded instead of appended to a different result set.
  const directoryRequestGeneration = useRef(0);
  const filterSignature = JSON.stringify([query, selectedCategory, selectedTags, selectedLetter, i18n.language]);
  const activeFilterSignature = useRef(filterSignature);
  useLayoutEffect(() => {
    activeFilterSignature.current = filterSignature;
  }, [filterSignature]);

  useEffect(() => {
    let cancelled = false;
    directoryRequestGeneration.current += 1;

    // Capture the current store state for the empty-database fallback.
    const currentPlaces = usePlacesStore.getState().places;
    const currentCategories = useCategoriesStore.getState().categories;
    const currentTags = useTagsStore.getState().tags;

    Promise.all([loadDirectoryEntriesFromPlaceDatabase(i18n.language), countPlacesInDatabase()])
      .then(([entries, databasePlaceCount]) => {
        if (cancelled) {
          return;
        }
        if (entries.length > 0 || databasePlaceCount > 0) {
          setDirectoryEntries(entries);
          setPlaceCount(databasePlaceCount);
          return;
        }
        setDirectoryEntries(getCachedDirectoryEntries(currentPlaces, currentCategories, currentTags, i18n.language));
        setPlaceCount(currentPlaces.length);
      })
      .catch(() => {
        if (!cancelled) {
          setDirectoryEntries(getCachedDirectoryEntries(currentPlaces, currentCategories, currentTags, i18n.language));
          setPlaceCount(currentPlaces.length);
        }
      });

    return () => {
      cancelled = true;
    };
    // Assignment edits can change directory counts without changing the
    // number of places, so observe the places snapshot as well.
  }, [directorySignature, i18n.language, places]);
  const categoryEntries = directoryEntries
    .filter((entry) => entry.type === "category")
    .map((entry) => ({ ...entry, label: getCategoryDisplayLabel(entry.keyword, i18n.language) }));
  const tagEntries = directoryEntries
    .filter((entry) => entry.type === "tag")
    .map((entry) => ({ ...entry, label: getCategoryDisplayLabel(entry.keyword, i18n.language) }));
  const topCategoryEntries = [...categoryEntries].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 10);
  const topTagEntries = tagEntries.slice(0, 12);
  const alphabet = useMemo(() => getAlphabet(isArabic), [isArabic]);

  useEffect(() => {
    if (directoryEntries.length === 0) return;
    void translateTermsAndCache(directoryEntries.map((entry) => entry.keyword));
  }, [directoryEntries]);

  useEffect(() => {
    let cancelled = false;
    const generation = ++directoryRequestGeneration.current;
    const pageSize = 100;
    setDirectoryLoading(true);
    setDirectoryLoadingMore(false);
    setDirectoryHasMore(false);
    const timeout = setTimeout(() => {
      queryDirectoryPlacesFromDatabase({
        query,
        category: selectedCategory,
        tags: selectedTags,
        letter: selectedLetter && selectedLetter !== alphabet[0] ? selectedLetter : undefined,
        language: i18n.language,
        limit: pageSize,
      })
        .then((nextPlaces) => {
          if (!cancelled && directoryRequestGeneration.current === generation) {
            setFilteredPlaces(nextPlaces);
            setDirectoryHasMore(nextPlaces.length === pageSize);
          }
        })
        .catch(() => {
          if (!cancelled && directoryRequestGeneration.current === generation) {
            setFilteredPlaces(
              filterPlacesInMemory(places, {
                query,
                selectedCategory,
                selectedTags,
                selectedLetter,
                alphabet,
                language: i18n.language,
                managedCategories,
                t,
              })
            );
            setDirectoryHasMore(false);
          }
        })
        .finally(() => {
          if (!cancelled && directoryRequestGeneration.current === generation) {
            setDirectoryLoading(false);
          }
        });
    }, 140);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      if (directoryRequestGeneration.current === generation) directoryRequestGeneration.current += 1;
    };
  }, [alphabet, i18n.language, managedCategories, places, query, selectedCategory, selectedLetter, selectedTags, t]);

  useEffect(() => {
    if (!categoryFilterParam) {
      return;
    }
    const matchingEntry = directoryEntries.find((entry) => entryMatchesFilter(entry, categoryFilterParam, i18n.language));
    if (matchingEntry?.type === "tag") {
      setSelectedTags([matchingEntry.keyword]);
    } else {
      setSelectedCategory(matchingEntry?.keyword ?? categoryFilterParam);
    }
    navigation.setParams({ categoryFilter: undefined });
  }, [categoryFilterParam, directoryEntries, i18n.language, navigation]);

  const activeFilterCount = Number(Boolean(selectedCategory)) + selectedTags.length;

  const loadMoreDirectoryPlaces = useCallback(() => {
    if (directoryLoading || directoryLoadingMore || !directoryHasMore) {
      return;
    }
    setDirectoryLoadingMore(true);
    const pageSize = 100;
    const generation = directoryRequestGeneration.current;
    const requestFilterSignature = filterSignature;
    queryDirectoryPlacesFromDatabase({
      query,
      category: selectedCategory,
      tags: selectedTags,
      letter: selectedLetter && selectedLetter !== alphabet[0] ? selectedLetter : undefined,
      language: i18n.language,
      limit: pageSize,
      offset: filteredPlaces.length,
    })
      .then((nextPlaces) => {
        if (directoryRequestGeneration.current !== generation || activeFilterSignature.current !== requestFilterSignature) {
          // CR-19: the filter changed while this page was in flight; its
          // rows belong to the previous result set and must be discarded.
          return;
        }
        setFilteredPlaces((current) => {
          // Dedupe defensively: a repeated page request must not duplicate rows.
          const seen = new Set(current.map((place) => place.id));
          return [...current, ...nextPlaces.filter((place) => !seen.has(place.id))];
        });
        setDirectoryHasMore(nextPlaces.length === pageSize);
      })
      .catch(() => {
        if (directoryRequestGeneration.current === generation && activeFilterSignature.current === requestFilterSignature) {
          setDirectoryHasMore(false);
        }
      })
      .finally(() => {
        if (directoryRequestGeneration.current === generation && activeFilterSignature.current === requestFilterSignature) {
          setDirectoryLoadingMore(false);
        }
      });
  }, [
    alphabet,
    directoryHasMore,
    directoryLoading,
    directoryLoadingMore,
    filteredPlaces.length,
    filterSignature,
    i18n.language,
    query,
    selectedCategory,
    selectedLetter,
    selectedTags,
  ]);

  const sections = useMemo(() => {
    const groups: Record<string, Place[]> = {};
    filteredPlaces.forEach((place) => {
      const letter = getFirstLetter(getPlaceDisplayName(place, t("directory.unnamedPlace")));
      if (!groups[letter]) {
        groups[letter] = [];
      }
      groups[letter].push(place);
    });
    return Object.keys(groups)
      .sort((a, b) => a.localeCompare(b, i18n.language))
      .map((letter) => ({
        title: letter,
        data: groups[letter].sort((a, b) => getPlaceDisplayName(a, "").localeCompare(getPlaceDisplayName(b, ""), i18n.language)),
      }));
  }, [filteredPlaces, i18n.language, t]);

  useDevRenderTimer("directory data", [directoryEntries.length, filteredPlaces.length, sections.length]);

  const openFilterModal = () => {
    setTempCategory(selectedCategory);
    setTempTags([...selectedTags]);
    setIsFilterModalOpen(true);
  };

  const clearVisibleFilters = () => {
    setSelectedCategory(undefined);
    setSelectedTags([]);
    setSelectedLetter(undefined);
  };

  const applyFilters = () => {
    setSelectedCategory(tempCategory);
    setSelectedTags([...tempTags]);
    setIsFilterModalOpen(false);
  };

  const renderPlaceItem = useCallback(
    ({ item }: { item: Place }) => (
      <PremiumDirectoryPlaceCard
        place={item}
        onPress={() => navigation.navigate("PlaceDetails", { placeId: item.id, returnTo: "Directory" })}
      />
    ),
    [navigation]
  );

  const renderSectionHeader = useCallback(
    ({ section: { title } }: { section: { title: string } }) => (
      <View style={[styles.sectionHeader, { backgroundColor: colors.background }]}>
        <View style={[styles.sectionLetter, { backgroundColor: colors.primarySoft, borderColor: colors.borderStrong }]}>
          <Text style={[styles.sectionHeaderText, { color: colors.primary, fontFamily: font.bold }]}>{title}</Text>
        </View>
      </View>
    ),
    [colors.background, colors.borderStrong, colors.primary, colors.primarySoft, font.bold]
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]} edges={["top", "left", "right"]}>
      <View style={[styles.header, { paddingHorizontal: spacing.md, paddingTop: spacing.sm }]}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.text, fontFamily: font.bold, textAlign }]}>{t("directory.title")}</Text>
          <Text style={[styles.summary, { color: colors.textMuted, fontFamily: font.medium, textAlign }]}>
            {t("directory.summary", {
              categories: categoryEntries.length,
              tags: tagEntries.length,
              places: placeCount || places.length,
            })}
          </Text>
        </View>

        <View style={[styles.searchRow, isArabic && styles.rowReverse, { gap: spacing.sm }]}>
          <View
            style={[
              styles.searchSurface,
              {
                backgroundColor: colors.surfaceGlassStrong,
                borderColor: isSearchFocused ? colors.primary : colors.border,
                borderRadius: radius.md,
                shadowColor: isSearchFocused ? colors.primary : colors.shadow,
                shadowOpacity: isSearchFocused ? 0.2 : 0.11,
                shadowRadius: isSearchFocused ? 20 : 14,
              },
            ]}
          >
            <Search size={17} color={isSearchFocused ? colors.primary : colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => setIsSearchFocused(false)}
              placeholder={t("common.search")}
              placeholderTextColor={colors.textSubtle}
              style={[
                styles.searchInput,
                {
                  color: colors.text,
                  fontFamily: font.regular,
                  textAlign,
                  writingDirection: isArabic ? "rtl" : "ltr",
                },
              ]}
            />
            {query ? (
              <IconButton
                accessibilityLabel={t("directory.clearAll")}
                icon={<X size={15} />}
                onPress={() => setQuery("")}
                radius={10}
                size={30}
                tone="ghost"
              />
            ) : null}
          </View>
          <View style={styles.filterButtonWrap}>
            <IconButton
              accessibilityLabel={t("directory.filter")}
              icon={<Filter size={18} />}
              onPress={openFilterModal}
              size={44}
              radius={radius.md}
            />
            {activeFilterCount > 0 ? (
              <View pointerEvents="none" style={[styles.filterBadge, { backgroundColor: colors.surfaceGlassStrong }]}>
                <Text style={{ color: colors.primary, fontFamily: font.bold, fontSize: 10 }}>{activeFilterCount}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderPlaceItem}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={8}
        windowSize={7}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={40}
        removeClippedSubviews
        onEndReached={loadMoreDirectoryPlaces}
        onEndReachedThreshold={0.55}
        style={styles.placesList}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 104 }]}
        ListHeaderComponent={
          <View style={styles.discoveryContent}>
            {topCategoryEntries.length > 0 ? (
              <View style={styles.discoverySection}>
                <Text style={[styles.discoveryLabel, { color: colors.text, fontFamily: font.semiBold, textAlign }]}>
                  {t("directory.topCategories")}
                </Text>
                <FlatList
                  data={topCategoryEntries}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyExtractor={(entry) => entry.keyword}
                  ListHeaderComponent={
                    <AllCategoryCard
                      count={placeCount || places.length}
                      selected={!selectedCategory}
                      onPress={() => setSelectedCategory(undefined)}
                    />
                  }
                  renderItem={({ item }) => (
                    <DirectoryCategoryCard
                      entry={item}
                      selected={selectedCategory === item.keyword}
                      tone={getEntryTone(item.label, colors)}
                      onPress={() => setSelectedCategory((current) => (current === item.keyword ? undefined : item.keyword))}
                    />
                  )}
                  contentContainerStyle={[styles.horizontalRail, { gap: spacing.xs }]}
                />
              </View>
            ) : null}

            {topTagEntries.length > 0 ? (
              <View style={styles.discoverySection}>
                <Text style={[styles.discoveryLabel, { color: colors.text, fontFamily: font.semiBold, textAlign }]}>
                  {t("directory.topTags")}
                </Text>
                <FlatList
                  data={topTagEntries}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyExtractor={(entry) => entry.keyword}
                  renderItem={({ item }) => (
                    <DirectoryTagChip
                      entry={item}
                      selected={selectedTags.includes(item.keyword)}
                      tone={getEntryTone(item.label, colors, true)}
                      onPress={() =>
                        setSelectedTags((current) =>
                          current.includes(item.keyword) ? current.filter((tag) => tag !== item.keyword) : [...current, item.keyword]
                        )
                      }
                    />
                  )}
                  contentContainerStyle={[styles.horizontalRail, { gap: spacing.xs }]}
                />
              </View>
            ) : null}

            <View style={[styles.resultsHeader, isArabic && styles.rowReverse]}>
              <View>
                <Text style={[styles.resultsTitle, { color: colors.text, fontFamily: font.semiBold, textAlign }]}>
                  {t("directory.showingCount", { count: filteredPlaces.length })}
                </Text>
                <Text style={[styles.resultsHint, { color: colors.textMuted, fontFamily: font.regular, textAlign }]}>
                  {selectedLetter || t("directory.allLetters")}
                </Text>
              </View>
              {activeFilterCount > 0 || selectedLetter ? (
                <Button compact title={t("directory.clearAll")} onPress={clearVisibleFilters} variant="ghost" style={styles.clearButton} />
              ) : null}
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.alphabetContent}>
              {alphabet.map((letter) => {
                const selected = selectedLetter === letter || (!selectedLetter && letter === alphabet[0]);
                return (
                  <Pressable
                    key={letter}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setSelectedLetter(letter === alphabet[0] ? undefined : selectedLetter === letter ? undefined : letter)}
                    style={[
                      styles.alphabetItem,
                      {
                        backgroundColor: selected ? colors.primaryGlass : colors.surfaceGlass,
                        borderColor: selected ? colors.primary : colors.border,
                        shadowColor: selected ? colors.primary : colors.shadow,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        color: selected ? colors.primary : colors.textMuted,
                        fontFamily: selected ? font.bold : font.medium,
                        fontSize: letter === alphabet[0] ? 11 : 12,
                        textAlign: "center",
                      }}
                    >
                      {letter === alphabet[0] ? t("directory.allLetters") : letter}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        }
        ListFooterComponent={directoryLoadingMore ? <ActivityIndicator color={colors.primary} style={styles.listFooterLoader} /> : null}
        ListEmptyComponent={
          directoryLoading ? (
            <ActivityIndicator color={colors.primary} style={styles.emptyLoader} />
          ) : (
            <View
              style={[
                styles.emptyContainer,
                {
                  backgroundColor: colors.surfaceGlassStrong,
                  borderColor: colors.border,
                  borderRadius: radius.xl,
                  shadowColor: colors.shadow,
                },
              ]}
            >
              <View style={[styles.emptyIcon, { backgroundColor: colors.primarySoft, borderColor: colors.borderStrong }]}>
                <Store size={28} color={colors.primary} strokeWidth={2} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text, fontFamily: font.semiBold, textAlign: "center" }]}>
                {t("common.empty")}
              </Text>
              <Text style={[styles.emptyText, { color: colors.textMuted, fontFamily: font.regular, textAlign: "center" }]}>
                {t("directory.empty")}
              </Text>
            </View>
          )
        }
      />

      <Modal visible={isFilterModalOpen} transparent animationType="slide" onRequestClose={() => setIsFilterModalOpen(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: colors.surfaceGlassStrong,
                borderColor: colors.glassBorder,
                borderRadius: radius.xl,
                shadowColor: colors.shadow,
              },
              elevation.raised,
            ]}
          >
            <View style={[styles.modalHeader, { borderColor: colors.separator, padding: spacing.md }]}>
              <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.lg }}>{t("directory.filter")}</Text>
              <IconButton
                accessibilityLabel={t("common.cancel")}
                icon={<X size={19} />}
                onPress={() => setIsFilterModalOpen(false)}
                size={38}
                radius={radius.md}
              />
            </View>
            <ScrollView contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}>
              <FilterGroup title={t("directory.selectCategory")}>
                <FilterChip
                  label={isArabic ? "\u0627\u0644\u0643\u0644" : "All"}
                  selected={!tempCategory}
                  tone={getEntryTone("", colors)}
                  onPress={() => setTempCategory(undefined)}
                />
                {categoryEntries.map((category) => (
                  <FilterChip
                    key={category.keyword}
                    label={getCategoryBilingualLabel(category.keyword)}
                    selected={tempCategory === category.keyword}
                    tone={getEntryTone(category.label, colors)}
                    onPress={() => setTempCategory(category.keyword)}
                  />
                ))}
              </FilterGroup>
              <FilterGroup title={t("directory.selectTags")}>
                {tagEntries.map((tag) => (
                  <FilterChip
                    key={tag.keyword}
                    label={getCategoryBilingualLabel(tag.keyword)}
                    selected={tempTags.includes(tag.keyword)}
                    tone={getEntryTone(tag.label, colors, true)}
                    onPress={() =>
                      setTempTags((current) =>
                        current.includes(tag.keyword) ? current.filter((value) => value !== tag.keyword) : [...current, tag.keyword]
                      )
                    }
                  />
                ))}
              </FilterGroup>
            </ScrollView>
            <View style={[styles.modalActions, { borderColor: colors.separator, gap: spacing.sm, padding: spacing.md }]}>
              <Button
                title={t("directory.clearAll")}
                onPress={() => {
                  setTempCategory(undefined);
                  setTempTags([]);
                }}
                variant="ghost"
                style={styles.modalActionButton}
              />
              <Button title={t("directory.apply")} onPress={applyFilters} style={styles.modalActionButton} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function AllCategoryCard({ count, onPress, selected }: { count: number; onPress: () => void; selected: boolean }) {
  const { colors, mode, typography, radius } = useTheme();
  const { t, i18n } = useTranslation();
  const palette = getButtonPalette(selected ? "primary" : "quiet", mode);
  const countLabel = getPlaceCountLabel(count, i18n.language);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t("directory.allLetters")}, ${t("directory.placeCount", { count })}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.categoryCard,
        {
          backgroundColor: mode === "dark" ? "#201634" : "#F5F1FF",
          borderColor: palette.border,
          borderRadius: radius.md,
          shadowColor: palette.glow,
          shadowOpacity: pressed ? 0.06 : 0.2,
          shadowRadius: pressed ? 4 : 11,
          shadowOffset: { width: 0, height: pressed ? 1 : 6 },
          elevation: pressed ? 2 : 6,
          transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={palette.gradient}
        start={{ x: 0.18, y: 0 }}
        end={{ x: 0.82, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.categoryCardTop}>
        <View style={[styles.categoryIconPlate, { backgroundColor: selected ? "rgba(255,255,255,0.2)" : colors.primarySoft }]}>
          <Store size={16} color={selected ? palette.text : colors.primary} strokeWidth={2.3} />
        </View>
        <View style={styles.categoryTextBlock}>
          <Text
            numberOfLines={1}
            style={[styles.categoryLabel, { color: selected ? palette.text : colors.text, fontFamily: typography.fonts.en.semiBold }]}
          >
            All
          </Text>
          <Text
            numberOfLines={1}
            style={[
              styles.categorySecondaryLabel,
              {
                color: selected ? "rgba(255,255,255,0.84)" : colors.textMuted,
                fontFamily: typography.fonts.ar.medium,
                writingDirection: "rtl",
                textAlign: "left",
              },
            ]}
          >
            الكل
          </Text>
        </View>
      </View>
      <View style={[styles.categoryCountField, { backgroundColor: selected ? "rgba(255,255,255,0.17)" : colors.primarySoft }]}>
        <Text
          style={[styles.categoryCount, { color: selected ? palette.text : colors.primary, fontFamily: typography.fonts.en.bold }]}
          numberOfLines={1}
        >
          {countLabel}
        </Text>
      </View>
    </Pressable>
  );
}

function DirectoryCategoryCard({
  entry,
  onPress,
  selected,
  tone,
}: {
  entry: DirectoryEntry;
  onPress: () => void;
  selected: boolean;
  tone: IconTone;
}) {
  const { colors, mode, typography, radius } = useTheme();
  const { t, i18n } = useTranslation();
  const Icon = useMemo(() => getCategoryIcon(entry.label), [entry.label]);
  const { english, arabic } = getCategoryBilingualParts(entry.keyword);
  const primaryLabel = english || arabic;
  const secondaryLabel = arabic || english;
  const showSecondary = Boolean(secondaryLabel && secondaryLabel !== primaryLabel);
  const countLabel = getPlaceCountLabel(entry.count, i18n.language);
  const palette = getButtonPalette(selected ? "primary" : "quiet", mode);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${primaryLabel}, ${t("directory.placeCount", { count: entry.count })}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.categoryCard,
        {
          backgroundColor: mode === "dark" ? "#201634" : "#F5F1FF",
          borderColor: palette.border,
          borderRadius: radius.md,
          shadowColor: palette.glow,
          shadowOpacity: pressed ? 0.06 : 0.2,
          shadowRadius: pressed ? 4 : 11,
          shadowOffset: { width: 0, height: pressed ? 1 : 6 },
          elevation: pressed ? 2 : 6,
          transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={palette.gradient}
        start={{ x: 0.18, y: 0 }}
        end={{ x: 0.82, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.categoryCardTop}>
        <View style={[styles.categoryIconPlate, { backgroundColor: selected ? "rgba(255,255,255,0.2)" : tone.background }]}>
          {/* eslint-disable-next-line react-hooks/static-components */}
          <Icon size={16} color={selected ? palette.text : tone.foreground} strokeWidth={2.3} />
        </View>
        <View style={styles.categoryTextBlock}>
          <Text
            numberOfLines={1}
            style={[
              styles.categoryLabel,
              {
                color: selected ? palette.text : colors.text,
                fontFamily: typography.fonts.en.semiBold,
                textAlign: "left",
                writingDirection: "ltr",
              },
            ]}
          >
            {primaryLabel}
          </Text>
          {showSecondary ? (
            <Text
              numberOfLines={1}
              style={[
                styles.categorySecondaryLabel,
                {
                  color: selected ? "rgba(255,255,255,0.84)" : colors.textMuted,
                  fontFamily: typography.fonts.ar.medium,
                  textAlign: "left",
                  writingDirection: "rtl",
                },
              ]}
            >
              {secondaryLabel}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={[styles.categoryCountField, { backgroundColor: selected ? "rgba(255,255,255,0.17)" : colors.primarySoft }]}>
        <Text
          style={[styles.categoryCount, { color: selected ? palette.text : colors.primary, fontFamily: typography.fonts.en.bold }]}
          numberOfLines={1}
        >
          {countLabel}
        </Text>
      </View>
    </Pressable>
  );
}

function getPlaceCountLabel(count: number, language: string) {
  if (language === "ar") {
    return `${count} ${count === 1 ? "مكان" : "أماكن"}`;
  }
  return `${count} ${count === 1 ? "place" : "places"}`;
}

function DirectoryTagChip({
  entry,
  onPress,
  selected,
  tone,
}: {
  entry: DirectoryEntry;
  onPress: () => void;
  selected: boolean;
  tone: IconTone;
}) {
  const { colors, mode, typography, spacing, radius } = useTheme();
  const { i18n } = useTranslation();
  const Icon = useMemo(() => getTagIcon(entry.label), [entry.label]);
  const { english, arabic } = getCategoryBilingualParts(entry.keyword);
  const isArabic = i18n.language === "ar";
  const primaryLabel = isArabic ? arabic || english : english || arabic;
  const secondaryLabel = isArabic ? english : arabic;
  const showSecondary =
    Boolean(secondaryLabel && primaryLabel) &&
    getTermCompactIdentityKey(secondaryLabel || "") !== getTermCompactIdentityKey(primaryLabel || "");
  const palette = getButtonPalette(selected ? "secondary" : "quiet", mode);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tagChip,
        {
          backgroundColor: mode === "dark" ? "#201634" : "#F5F1FF",
          borderColor: palette.border,
          borderRadius: radius.md,
          gap: spacing.xs,
          shadowColor: palette.glow,
          shadowOpacity: pressed ? 0.05 : 0.17,
          shadowRadius: pressed ? 3 : 9,
          shadowOffset: { width: 0, height: pressed ? 1 : 5 },
          elevation: pressed ? 2 : 5,
          transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.97 : 1 }],
        },
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={palette.gradient}
        start={{ x: 0.18, y: 0 }}
        end={{ x: 0.82, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Icon is memoized above (useMemo on entry.label) — stable reference. */}
      {/* eslint-disable-next-line react-hooks/static-components */}
      <Icon size={16} color={selected ? palette.text : colors.textMuted} />
      <View style={styles.tagTextBlock}>
        <Text
          numberOfLines={1}
          style={{
            color: selected ? palette.text : colors.text,
            fontFamily: isArabic ? typography.fonts.ar.semiBold : typography.fonts.en.semiBold,
            fontSize: 12.5,
            lineHeight: 15,
            textAlign: isArabic ? "right" : "left",
            writingDirection: isArabic ? "rtl" : "ltr",
          }}
        >
          {primaryLabel || entry.label}
        </Text>
        {showSecondary ? (
          <Text
            numberOfLines={1}
            style={{
              color: selected ? "rgba(255,255,255,0.84)" : colors.textMuted,
              fontFamily: isArabic ? typography.fonts.en.medium : typography.fonts.ar.medium,
              fontSize: 11.5,
              lineHeight: 14,
              writingDirection: isArabic ? "ltr" : "rtl",
              textAlign: isArabic ? "right" : "right",
            }}
          >
            {secondaryLabel}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const PremiumDirectoryPlaceCard = memo(function PremiumDirectoryPlaceCard({ place, onPress }: { place: Place; onPress: () => void }) {
  const { colors, mode, typography, radius, elevation3d } = useTheme();
  const { t, i18n } = useTranslation();
  const isArabic = i18n.language === "ar";
  const font = isArabic ? typography.fonts.ar : typography.fonts.en;
  const textAlign = isArabic ? "right" : "left";
  const title = getPlaceDisplayName(place, t("directory.unnamedPlace"));
  const category = place.categories[0];
  const categoryLabel = category ? getCategoryBilingualLabel(category) : t("directory.noCategory");
  const tagLabels = place.keywords.slice(0, 2).map((tag) => getCategoryBilingualLabel(tag));
  const Icon = useMemo(() => getCategoryIcon(category || ""), [category]);
  const Chevron = isArabic ? ChevronLeft : ChevronRight;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.placeCard,
        isArabic && styles.rowReverse,
        {
          backgroundColor: mode === "dark" ? "#221A3B" : "#FFFFFF",
          borderColor: mode === "dark" ? colors.borderStrong : colors.glassBorder,
          borderRadius: radius.lg,
          shadowColor: colors.glow,
          shadowOpacity: pressed ? 0.05 : elevation3d.resting.shadowOpacity,
          shadowRadius: pressed ? 6 : elevation3d.resting.shadowRadius,
          shadowOffset: { width: 0, height: pressed ? 2 : 8 },
          elevation: pressed ? elevation3d.pressed.elevation : elevation3d.resting.elevation,
          transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.985 : 1 }],
        },
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={mode === "dark" ? ["#342750", "#281E43", "#1D1635"] : ["#FFFFFF", "#FBF8FF", "#F3ECFF"]}
        start={{ x: 0.12, y: 0 }}
        end={{ x: 0.88, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {place.photos[0] ? (
        <Image
          source={{ uri: place.photos[0] }}
          contentFit="cover"
          allowDownscaling
          cachePolicy="disk"
          recyclingKey={place.photos[0]}
          style={[styles.placeThumbnail, { borderRadius: radius.md }]}
        />
      ) : (
        <View
          style={[
            styles.placeThumbnail,
            styles.placeThumbnailFallback,
            { backgroundColor: colors.primarySoft, borderColor: colors.borderStrong, borderRadius: radius.md },
          ]}
        >
          {/* eslint-disable-next-line react-hooks/static-components */}
          <Icon size={21} color={colors.primary} strokeWidth={2.1} />
        </View>
      )}

      <View style={styles.placeContent}>
        <Text
          numberOfLines={1}
          style={[
            styles.placeTitle,
            { color: colors.text, fontFamily: font.semiBold, textAlign, writingDirection: isArabic ? "rtl" : "ltr" },
          ]}
        >
          {title}
        </Text>
        <Text
          numberOfLines={1}
          style={[
            styles.placeCategory,
            { color: colors.primary, fontFamily: font.medium, textAlign, writingDirection: isArabic ? "rtl" : "ltr" },
          ]}
        >
          {categoryLabel}
        </Text>
        {place.location.address ? (
          <View style={[styles.placeMetaRow, isArabic && styles.rowReverse]}>
            <MapPin size={13} color={colors.textMuted} />
            <Text numberOfLines={1} style={[styles.placeMeta, { color: colors.textMuted, fontFamily: font.regular, textAlign }]}>
              {place.location.address}
            </Text>
          </View>
        ) : null}
        {tagLabels.length > 0 ? (
          <View style={[styles.placeTagRow, isArabic && styles.rowReverse]}>
            {tagLabels.map((tag) => (
              <View key={tag} style={[styles.placeTag, { backgroundColor: colors.tagSoft, borderColor: colors.tagBorder }]}>
                <Text style={[styles.placeTagText, { color: colors.tag, fontFamily: font.medium }]} numberOfLines={1}>
                  {tag}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <View style={[styles.placeChevron, { backgroundColor: colors.primarySoft }]}>
        <Chevron size={15} color={colors.primary} strokeWidth={2.5} />
      </View>
    </Pressable>
  );
});

function FilterGroup({ children, title }: { children: React.ReactNode; title: string }) {
  const { colors, typography } = useTheme();
  const { i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  return (
    <View style={styles.filterGroup}>
      <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}>{title}</Text>
      <View style={styles.filterChipWrap}>{children}</View>
    </View>
  );
}

function FilterChip({ label, onPress, selected, tone }: { label: string; onPress: () => void; selected: boolean; tone: IconTone }) {
  const { colors, typography, radius, elevation } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.filterChip,
        {
          backgroundColor: selected ? tone.background : colors.surfaceGlass,
          borderColor: selected ? tone.foreground : colors.border,
          borderRadius: radius.md,
          shadowColor: colors.shadow,
          opacity: pressed ? 0.78 : 1,
        },
        elevation.soft,
      ]}
    >
      <MixedLanguageText weight="medium" style={{ color: selected ? tone.foreground : colors.text, fontSize: typography.size.sm }}>
        {label}
      </MixedLanguageText>
    </Pressable>
  );
}

function hasAny(value: string, terms: string[]) {
  return terms.some((term) => value.includes(term.toLowerCase()));
}

function getAlphabet(isArabic: boolean) {
  if (!isArabic) {
    return ["All", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")];
  }
  return [
    "\u0627\u0644\u0643\u0644",
    "\u0627",
    "\u0628",
    "\u062a",
    "\u062b",
    "\u062c",
    "\u062d",
    "\u062e",
    "\u062f",
    "\u0630",
    "\u0631",
    "\u0632",
    "\u0633",
    "\u0634",
    "\u0635",
    "\u0636",
    "\u0637",
    "\u0638",
    "\u0639",
    "\u063a",
    "\u0641",
    "\u0642",
    "\u0643",
    "\u0644",
    "\u0645",
    "\u0646",
    "\u0647",
    "\u0648",
    "\u064a",
  ];
}

function getFirstLetter(name: string) {
  return name.trim().charAt(0).toUpperCase() || "#";
}

function entryMatchesFilter(entry: DirectoryEntry, filter: string, language: string) {
  const filterKey = getTermCompactIdentityKey(getCategoryDisplayLabel(filter, language));
  return (
    entry.keyword === filter ||
    getTermCompactIdentityKey(entry.keyword) === getTermCompactIdentityKey(filter) ||
    getTermCompactIdentityKey(entry.label) === filterKey ||
    entry.searchTerms.some((term) => getTermCompactIdentityKey(term) === getTermCompactIdentityKey(filter))
  );
}

function placeMatchesCategory(place: Place, category: string, language: string) {
  const selectedKey = getTermCompactIdentityKey(getCategoryDisplayLabel(category, language));
  return place.categories.some(
    (placeCategory) => getTermCompactIdentityKey(getCategoryDisplayLabel(placeCategory, language)) === selectedKey
  );
}

function placeMatchesTag(place: Place, tag: string) {
  const selectedKey = getTermCompactIdentityKey(tag);
  return place.keywords.some((keyword) => getTermCompactIdentityKey(keyword) === selectedKey);
}

function filterPlacesInMemory(
  places: Place[],
  options: {
    query: string;
    selectedCategory?: string;
    selectedTags: string[];
    selectedLetter?: string;
    alphabet: string[];
    language: string;
    managedCategories: string[];
    t: (key: string) => string;
  }
) {
  const cleanQuery = options.query.trim().toLocaleLowerCase();
  return places
    .filter((place) => {
      if (cleanQuery) {
        const searchText =
          place.searchText ?? (place.searchTerms ?? getPlaceSearchTerms(place, options.managedCategories)).join(" ").toLocaleLowerCase();
        if (!searchText.includes(cleanQuery) && !getPlaceDisplayName(place, "").toLocaleLowerCase().includes(cleanQuery)) {
          return false;
        }
      }

      if (options.selectedCategory && !placeMatchesCategory(place, options.selectedCategory, options.language)) {
        return false;
      }

      if (options.selectedTags.length > 0 && !options.selectedTags.every((tag) => placeMatchesTag(place, tag))) {
        return false;
      }

      if (options.selectedLetter && options.selectedLetter !== options.alphabet[0]) {
        const letter = getFirstLetter(getPlaceDisplayName(place, options.t("directory.unnamedPlace")));
        if (letter !== options.selectedLetter) {
          return false;
        }
      }

      return true;
    })
    .slice(0, 100);
}

function getEntryTone(_label: string, colors: ReturnType<typeof useTheme>["colors"], tag = false): IconTone {
  return tag ? { background: colors.tagGlass, foreground: colors.tag } : { background: colors.categoryGlass, foreground: colors.category };
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  rowReverse: {
    flexDirection: "row-reverse",
  },
  header: {
    gap: 2,
    paddingBottom: 9,
  },
  titleRow: {
    gap: 0,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.7,
  },
  summary: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
  },
  searchSurface: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: 42,
    paddingHorizontal: 0,
    paddingVertical: 0,
    fontSize: 13.5,
  },
  filterButtonWrap: {
    position: "relative",
  },
  filterBadge: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 17,
    height: 17,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  placesList: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
  },
  discoveryContent: {
    paddingBottom: 4,
  },
  discoverySection: {
    gap: 3,
    marginTop: 7,
  },
  discoveryLabel: {
    paddingHorizontal: 16,
    fontSize: 13,
    lineHeight: 18,
  },
  horizontalRail: {
    paddingHorizontal: 16,
    paddingRight: 24,
    paddingTop: 8,
    paddingBottom: 10,
  },
  categoryCard: {
    width: 168,
    height: 108,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingTop: 9,
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "space-between",
    overflow: "hidden",
  },
  categoryIconPlate: {
    width: 32,
    height: 32,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  categoryCardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 53,
  },
  categoryTextBlock: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  categoryLabel: {
    fontSize: 13.5,
    lineHeight: 18,
    textAlign: "left",
  },
  categorySecondaryLabel: {
    fontSize: 11.5,
    lineHeight: 15,
    textAlign: "left",
  },
  categoryCount: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
  },
  categoryCountField: {
    height: 29,
    marginHorizontal: -9,
    alignItems: "center",
    justifyContent: "center",
  },
  tagChip: {
    minHeight: 40,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
  },
  tagTextBlock: {
    minWidth: 0,
    maxWidth: 128,
  },
  resultsHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 9,
    marginBottom: 4,
    paddingHorizontal: 16,
  },
  resultsTitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  resultsHint: {
    marginTop: 1,
    fontSize: 11,
    lineHeight: 15,
  },
  clearButton: {
    paddingHorizontal: 9,
  },
  alphabetContent: {
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 3,
    paddingBottom: 7,
  },
  alphabetItem: {
    minWidth: 36,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 7,
    elevation: 2,
  },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingTop: 5,
    paddingBottom: 5,
    alignItems: "flex-start",
  },
  sectionLetter: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeaderText: {
    fontSize: 14,
    lineHeight: 18,
  },
  placeCard: {
    minHeight: 76,
    marginHorizontal: 16,
    marginBottom: 8,
    borderWidth: 1,
    padding: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
    overflow: "hidden",
  },
  placeThumbnail: {
    width: 56,
    height: 56,
  },
  placeThumbnailFallback: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  placeContent: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  placeTitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  placeCategory: {
    fontSize: 12,
    lineHeight: 16,
  },
  placeMetaRow: {
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  placeMeta: {
    flex: 1,
    minWidth: 0,
    fontSize: 11,
    lineHeight: 15,
  },
  placeTagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 1,
    overflow: "hidden",
  },
  placeTag: {
    maxWidth: 104,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  placeTagText: {
    fontSize: 9.5,
    lineHeight: 12,
  },
  placeChevron: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  listFooterLoader: {
    paddingVertical: 18,
  },
  emptyLoader: {
    paddingVertical: 48,
  },
  emptyContainer: {
    marginHorizontal: 16,
    marginTop: 10,
    paddingHorizontal: 28,
    paddingVertical: 32,
    borderWidth: 1,
    alignItems: "center",
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.1,
    shadowRadius: 24,
    elevation: 8,
  },
  emptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    marginTop: 16,
    fontSize: 17,
    lineHeight: 23,
  },
  emptyText: {
    maxWidth: 290,
    marginTop: 6,
    fontSize: 14,
    lineHeight: 21,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalContent: {
    maxHeight: "82%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  filterGroup: {
    gap: 10,
  },
  filterChipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  filterChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  modalActions: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  modalActionButton: {
    flex: 1,
  },
});
