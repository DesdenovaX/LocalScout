import { memo, useCallback, useEffect, useMemo, useState, useRef } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import {
  Car,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Cookie,
  Dumbbell,
  Filter,
  Flame,
  Glasses,
  Leaf,
  MapPin,
  Pill,
  Scissors,
  Search,
  Shirt,
  ShoppingCart,
  Store,
  Tag,
  Tv,
  Utensils,
  Wrench,
  X,
} from "lucide-react-native";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { MixedLanguageText } from "../components/ui/MixedLanguageText";
import { useDevRenderTimer } from "../hooks/useDevRenderTimer";
import { DirectoryEntry, getCachedDirectoryEntries } from "../services/directoryIndex";
import { getCategoryBilingualLabel, getCategoryBilingualParts, getCategoryDisplayLabel } from "../services/categoryLabels";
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

export function getCategoryIcon(label: string) {
  const norm = label.toLowerCase().trim();
  if (hasAny(norm, ["pharmacy", "medicine", "health", "صيدلية", "دواء", "علاج"])) return Pill;
  if (hasAny(norm, ["supermarket", "grocery", "market", "vegetable", "fruit", "بقالة", "سوبر", "خضروات", "خضار"])) {
    return ShoppingCart;
  }
  if (hasAny(norm, ["bakery", "bread", "pastry", "مخبز", "خبز", "عيش"])) return Cookie;
  if (hasAny(norm, ["cafe", "coffee", "tea", "كافيه", "قهوة", "شاي"])) return Coffee;
  if (hasAny(norm, ["gym", "fitness", "sports", "جيم", "لياقة", "رياضة"])) return Dumbbell;
  if (hasAny(norm, ["restaurant", "food", "مطعم", "طعام", "اكل", "أكل"])) return Utensils;
  if (hasAny(norm, ["barber", "salon", "beauty", "حلاق", "تجميل", "شعر"])) return Scissors;
  if (hasAny(norm, ["repair", "workshop", "plumbing", "electrician", "صيانة", "ورشة", "سباكة", "كهرباء"])) return Wrench;
  if (hasAny(norm, ["optics", "glasses", "نظارات"])) return Glasses;
  if (hasAny(norm, ["tailor", "clothing", "خياطة", "ملابس"])) return Shirt;
  if (hasAny(norm, ["electronics", "device", "إلكترونيات", "الكترونيات", "أجهزة", "اجهزة"])) return Tv;
  if (hasAny(norm, ["car", "tire", "سيارات", "بنشر", "كاوتش"])) return Car;
  return Store;
}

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

  useEffect(() => {
    let cancelled = false;
    directoryRequestGeneration.current += 1;
    setDirectoryLoading(true);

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
      })
      .finally(() => {
        if (!cancelled) {
          setDirectoryLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
    // Assignment edits can change directory counts without changing the
    // number of places, so observe the places snapshot as well.
  }, [directorySignature, i18n.language, places]);
  const categoryEntries = useMemo(() => directoryEntries.filter((entry) => entry.type === "category"), [directoryEntries]);
  const tagEntries = useMemo(() => directoryEntries.filter((entry) => entry.type === "tag"), [directoryEntries]);
  const topCategoryEntries = useMemo(
    () => [...categoryEntries].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 10),
    [categoryEntries]
  );
  const topTagEntries = useMemo(() => tagEntries.slice(0, 12), [tagEntries]);
  const alphabet = useMemo(() => getAlphabet(isArabic), [isArabic]);

  useEffect(() => {
    let cancelled = false;
    const pageSize = 100;
    const timeout = setTimeout(() => {
      setDirectoryLoading(true);
      queryDirectoryPlacesFromDatabase({
        query,
        category: selectedCategory,
        tags: selectedTags,
        letter: selectedLetter && selectedLetter !== alphabet[0] ? selectedLetter : undefined,
        language: i18n.language,
        limit: pageSize,
      })
        .then((nextPlaces) => {
          if (!cancelled) {
            setFilteredPlaces(nextPlaces);
            setDirectoryHasMore(nextPlaces.length === pageSize);
          }
        })
        .catch(() => {
          if (!cancelled) {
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
          if (!cancelled) {
            setDirectoryLoading(false);
          }
        });
    }, 140);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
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
        if (directoryRequestGeneration.current !== generation) {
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
        if (directoryRequestGeneration.current === generation) {
          setDirectoryHasMore(false);
        }
      })
      .finally(() => setDirectoryLoadingMore(false));
  }, [
    alphabet,
    directoryHasMore,
    directoryLoading,
    directoryLoadingMore,
    filteredPlaces.length,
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
        <Text style={[styles.eyebrow, { color: colors.primary, fontFamily: font.semiBold, textAlign }]}>{t("directory.subtitle")}</Text>
        <View style={[styles.titleRow, isArabic && styles.rowReverse]}>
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
                borderRadius: radius.lg,
                shadowColor: isSearchFocused ? colors.primary : colors.shadow,
                shadowOpacity: isSearchFocused ? 0.2 : 0.11,
                shadowRadius: isSearchFocused ? 20 : 14,
              },
            ]}
          >
            <Search size={19} color={isSearchFocused ? colors.primary : colors.textMuted} />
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
              size={52}
              radius={radius.lg}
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
        contentContainerStyle={[styles.listContent, { paddingBottom: 104 }]}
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
                  contentContainerStyle={[styles.horizontalRail, { gap: spacing.sm }]}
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
                        backgroundColor: selected ? colors.primary : colors.surfaceGlass,
                        borderColor: selected ? colors.primary : colors.border,
                        shadowColor: selected ? colors.primary : colors.shadow,
                      },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        color: selected ? colors.textInverse : colors.textMuted,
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
  const { colors, typography, radius } = useTheme();
  const { t, i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.categoryCard,
        {
          backgroundColor: selected ? colors.primary : colors.surfaceGlassStrong,
          borderColor: selected ? colors.primary : colors.border,
          borderRadius: radius.lg,
          shadowColor: selected ? colors.primary : colors.shadow,
          shadowOpacity: pressed ? 0.05 : selected ? 0.2 : 0.1,
          shadowRadius: pressed ? 6 : 14,
          transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      <View style={[styles.categoryIconPlate, { backgroundColor: selected ? "rgba(255,255,255,0.18)" : colors.primarySoft }]}>
        <Store size={19} color={selected ? colors.textInverse : colors.primary} strokeWidth={2.3} />
      </View>
      <Text
        numberOfLines={1}
        style={[styles.categoryLabel, { color: selected ? colors.textInverse : colors.text, fontFamily: font.semiBold }]}
      >
        {t("directory.allLetters")}
      </Text>
      <Text style={[styles.categoryCount, { color: selected ? colors.textInverse : colors.textMuted, fontFamily: font.medium }]}>
        {t("directory.placeCount", { count })}
      </Text>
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
  const { colors, typography, radius } = useTheme();
  const { t, i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const Icon = useMemo(() => getCategoryIcon(entry.label), [entry.label]);
  const { english, arabic } = useMemo(() => getCategoryBilingualParts(entry.keyword), [entry.keyword]);
  const isArabic = i18n.language === "ar";
  const primaryLabel = isArabic ? arabic || english : english || arabic;
  const secondaryLabel = isArabic ? english : arabic;
  const showSecondary = Boolean(secondaryLabel && secondaryLabel !== primaryLabel);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.categoryCard,
        {
          backgroundColor: selected ? colors.categoryGlass : colors.surfaceGlassStrong,
          borderColor: selected ? colors.category : colors.border,
          borderRadius: radius.lg,
          shadowColor: selected ? colors.category : colors.shadow,
          shadowOpacity: pressed ? 0.05 : selected ? 0.2 : 0.1,
          shadowRadius: pressed ? 6 : 14,
          transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      <View style={[styles.categoryIconPlate, { backgroundColor: selected ? colors.categorySoft : tone.background }]}>
        {/* eslint-disable-next-line react-hooks/static-components */}
        <Icon size={19} color={tone.foreground} strokeWidth={2.3} />
      </View>
      <View style={styles.categoryTextBlock}>
        <Text
          numberOfLines={1}
          style={[
            styles.categoryLabel,
            {
              color: selected ? colors.category : colors.text,
              fontFamily: isArabic ? typography.fonts.ar.semiBold : typography.fonts.en.semiBold,
              writingDirection: isArabic ? "rtl" : "ltr",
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
                color: colors.textMuted,
                fontFamily: isArabic ? typography.fonts.en.medium : typography.fonts.ar.medium,
                writingDirection: isArabic ? "ltr" : "rtl",
              },
            ]}
          >
            {secondaryLabel}
          </Text>
        ) : null}
      </View>
      <Text style={[styles.categoryCount, { color: colors.textMuted, fontFamily: font.medium }]} numberOfLines={1}>
        {t("directory.placeCount", { count: entry.count })}
      </Text>
    </Pressable>
  );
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
  const { colors, typography, spacing, radius } = useTheme();
  const { i18n } = useTranslation();
  const Icon = useMemo(() => getTagIcon(entry.label), [entry.label]);
  const { english, arabic } = useMemo(() => getCategoryBilingualParts(entry.keyword), [entry.keyword]);
  const isArabic = i18n.language === "ar";
  const primaryLabel = isArabic ? arabic || english : english || arabic;
  const secondaryLabel = isArabic ? english : arabic;
  const showSecondary =
    Boolean(secondaryLabel && primaryLabel) &&
    getTermCompactIdentityKey(secondaryLabel || "") !== getTermCompactIdentityKey(primaryLabel || "");

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tagChip,
        {
          backgroundColor: selected ? tone.background : colors.surfaceGlassStrong,
          borderColor: selected ? tone.foreground : colors.border,
          borderRadius: radius.md,
          shadowColor: selected ? tone.foreground : colors.shadow,
          shadowOpacity: pressed ? 0.04 : selected ? 0.18 : 0.08,
          shadowRadius: pressed ? 4 : 10,
          gap: spacing.xs,
          transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      {/* Icon is memoized above (useMemo on entry.label) — stable reference. */}
      {/* eslint-disable-next-line react-hooks/static-components */}
      <Icon size={16} color={selected ? tone.foreground : colors.textMuted} />
      <View style={styles.tagTextBlock}>
        <Text
          numberOfLines={1}
          style={{
            color: selected ? tone.foreground : colors.text,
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
              color: selected ? tone.foreground : colors.textMuted,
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
  const { colors, typography, radius } = useTheme();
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
          backgroundColor: colors.surfaceGlassStrong,
          borderColor: colors.border,
          borderRadius: radius.lg,
          shadowColor: colors.shadow,
          shadowOpacity: pressed ? 0.05 : 0.12,
          shadowRadius: pressed ? 7 : 18,
          transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.988 : 1 }],
        },
      ]}
    >
      {place.photos[0] ? (
        <Image source={{ uri: place.photos[0] }} style={[styles.placeThumbnail, { borderRadius: radius.md }]} />
      ) : (
        <View
          style={[
            styles.placeThumbnail,
            styles.placeThumbnailFallback,
            { backgroundColor: colors.primarySoft, borderColor: colors.borderStrong, borderRadius: radius.md },
          ]}
        >
          {/* eslint-disable-next-line react-hooks/static-components */}
          <Icon size={25} color={colors.primary} strokeWidth={2.1} />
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
        <Chevron size={16} color={colors.primary} strokeWidth={2.5} />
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
          borderColor: selected ? tone.foreground : colors.glassBorder,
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
    gap: 3,
    paddingBottom: 12,
  },
  eyebrow: {
    fontSize: 12,
    lineHeight: 17,
    letterSpacing: 0.2,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.7,
  },
  summary: {
    flex: 1,
    flexShrink: 1,
    fontSize: 11,
    lineHeight: 15,
    paddingBottom: 3,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 10,
  },
  searchSurface: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: 50,
    paddingHorizontal: 0,
    paddingVertical: 0,
    fontSize: 14,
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
    gap: 7,
    marginTop: 6,
  },
  discoveryLabel: {
    paddingHorizontal: 16,
    fontSize: 14,
    lineHeight: 20,
  },
  horizontalRail: {
    paddingHorizontal: 16,
    paddingRight: 24,
    paddingTop: 4,
    paddingBottom: 10,
  },
  categoryCard: {
    width: 146,
    minHeight: 112,
    borderWidth: 1,
    padding: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
  },
  categoryIconPlate: {
    width: 36,
    height: 36,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  categoryTextBlock: {
    minWidth: 0,
  },
  categoryLabel: {
    marginTop: 8,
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
    marginTop: "auto",
    paddingTop: 5,
    fontSize: 10.5,
    lineHeight: 13,
    textAlign: "left",
  },
  tagChip: {
    minHeight: 46,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  tagTextBlock: {
    minWidth: 0,
    maxWidth: 150,
  },
  resultsHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 14,
    marginBottom: 6,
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
    paddingBottom: 12,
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
    paddingTop: 8,
    paddingBottom: 6,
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
    minHeight: 96,
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  placeThumbnail: {
    width: 72,
    height: 72,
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
    marginTop: 3,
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
    width: 30,
    height: 30,
    borderRadius: 15,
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
