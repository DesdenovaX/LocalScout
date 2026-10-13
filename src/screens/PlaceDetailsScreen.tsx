import { ReactNode, useEffect, useRef, useState } from "react";
import { confirmDelete } from "../services/confirmDelete";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ChevronLeft,
  Edit3,
  ExternalLink,
  FileText,
  MapPinned,
  MoreVertical,
  NotebookPen,
  Phone,
  Send,
  Tag,
  Trash,
  X,
} from "lucide-react-native";
import { Button } from "../components/ui/Button";
import { ConfirmationDialog } from "../components/ui/ConfirmationDialog";
import { IconButton } from "../components/ui/IconButton";
import { InputField } from "../components/ui/InputField";
import { RatingStars } from "../components/ui/RatingStars";
import { ZoomablePhotoModal } from "../components/ui/ZoomablePhotoModal";
import { WhatsAppIcon } from "../components/ui/WhatsAppIcon";
import { MixedLanguageText } from "../components/ui/MixedLanguageText";
import { getCategoryBilingualLabel, getCategoryDisplayLabel } from "../services/categoryLabels";
import { openLocationInMaps } from "../services/location";
import { openTelUrl, openWhatsAppNumber } from "../services/linking";
import { sharePlace } from "../services/backup";
import { getPlaceDirectoryCategoryTerms, getPlaceDirectoryTagTerms, getPlaceDisplayName } from "../services/placeLabels";
import { canUseWhatsAppNumber, formatPhoneNumberForDisplay, getPlacePhoneNumbers } from "../services/placePhones";
import { usePlacesStore } from "../store/placesStore";
import { useTheme } from "../theme";
import { RootStackParamList } from "../navigation/AppNavigator";

type Props = NativeStackScreenProps<RootStackParamList, "PlaceDetails">;

export function PlaceDetailsScreen({ route, navigation }: Props) {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const contentWidth = Math.max(0, width - spacing.md * 2);
  const heroHeight = Math.min(238, Math.max(184, contentWidth * 0.5));
  const snapshotPlace = usePlacesStore((state) => state.getPlace(route.params.placeId));
  const getPlaceAsync = usePlacesStore((state) => state.getPlaceAsync);
  const updatePlacePrivateFields = usePlacesStore((state) => state.updatePlacePrivateFields);
  const deletePlace = usePlacesStore((state) => state.deletePlace);
  const [loadedPlace, setLoadedPlace] = useState(snapshotPlace);
  const place = snapshotPlace ?? loadedPlace;
  const [ratingQuality, setRatingQuality] = useState<number | undefined>(place?.ratingQuality ?? place?.personalRating);
  const [ratingPrice, setRatingPrice] = useState<number | undefined>(place?.ratingPrice ?? place?.personalRating);
  const [note, setNote] = useState(place?.personalNote ?? "");
  const [publicNote, setPublicNote] = useState(place?.publicNote ?? "");
  const [showClosedWarning, setShowClosedWarning] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [previewPhotoUri, setPreviewPhotoUri] = useState<string | undefined>();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isNotesOpen, setIsNotesOpen] = useState(false);
  // CR-04: private-field persistence failures must be visible and retryable.
  const [saveError, setSaveError] = useState("");
  const privateSaveTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (snapshotPlace) {
      return;
    }
    let cancelled = false;
    getPlaceAsync(route.params.placeId)
      .then((nextPlace) => {
        if (!cancelled) {
          setLoadedPlace(nextPlace);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [getPlaceAsync, route.params.placeId, snapshotPlace]);

  useEffect(() => {
    if (!place) {
      return;
    }
    setRatingQuality(place.ratingQuality ?? place.personalRating);
    setRatingPrice(place.ratingPrice ?? place.personalRating);
    setNote(place.personalNote ?? "");
    setPublicNote(place.publicNote ?? "");
    // Reset local drafts only when changing places; same-place store updates must not overwrite unsaved edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place?.id]);

  // Pending rating saves retain their place and values when navigating away.

  if (!place) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: colors.background, padding: spacing.md }]}>
        <Text style={{ color: colors.textMuted, fontFamily: font.regular }}>{t("common.empty")}</Text>
      </SafeAreaView>
    );
  }

  const persistPrivateFields = async (
    nextQuality: number | undefined,
    nextPrice: number | undefined,
    nextNote = note,
    nextPublicNote = publicNote
  ): Promise<boolean> => {
    // CR-04: await the durable write; on failure show a retryable error
    // instead of pretending the rating/note was saved.
    try {
      await updatePlacePrivateFields(place.id, {
        // Migrate the legacy combined rating into the two explicit fields so
        // a cleared field cannot reappear through the personalRating fallback.
        personalRating: undefined,
        ratingQuality: normalizeRating(nextQuality),
        ratingPrice: normalizeRating(nextPrice),
        personalNote: nextNote,
        publicNote: nextPublicNote,
      });
      setSaveError("");
      return true;
    } catch {
      setSaveError(t("details.saveFailed"));
      return false;
    }
  };
  const savePrivateFields = (nextQuality: number | undefined, nextPrice: number | undefined) => {
    if (privateSaveTimeout.current) {
      clearTimeout(privateSaveTimeout.current);
    }
    privateSaveTimeout.current = setTimeout(() => {
      void persistPrivateFields(nextQuality, nextPrice, place.personalNote ?? "", place.publicNote ?? "");
    }, 220);
  };
  const saveNotes = async () => {
    if (((place.personalNote?.trim() && !note.trim()) || (place.publicNote?.trim() && !publicNote.trim())) &&
      !await confirmDelete(t, t("details.notes"))) return;
    if (privateSaveTimeout.current) {
      clearTimeout(privateSaveTimeout.current);
    }
    // CR-04: keep the note draft open until the write actually commits.
    const saved = await persistPrivateFields(ratingQuality, ratingPrice, note, publicNote);
    if (saved === false) {
      return;
    }
    setIsNotesOpen(false);
  };
  const isOpen = getOpenState(place.workingHours?.open, place.workingHours?.close);
  const hasWorkingHours = Boolean(place.workingHours?.open && place.workingHours?.close);
  const shouldWarnClosed = hasWorkingHours && !isOpen;
  const title = getPlaceDisplayName(place, t("directory.unnamedPlace"));
  const categoryLabels = getPlaceBilingualCategoryLabels(place, 20);
  const tagLabels = getPlaceBilingualTagLabels(place, 20);
  const phoneNumbers = getPlacePhoneNumbers(place);
  const phoneCountryCode = place.location.countryCode;
  const menuPhotos = place.menuPhotos ?? [];

  const openMaps = () => {
    if (shouldWarnClosed && !showClosedWarning) {
      setShowClosedWarning(true);
      return;
    }
    void openLocationInMaps(place.location);
  };

  const share = async () => {
    setSharing(true);
    try {
      await sharePlace(place);
    } finally {
      setSharing(false);
    }
  };

  const showOnAppMap = () => {
    navigation.navigate("Tabs", {
      screen: "MapTab",
      params: {
        focusPlaceId: place.id,
        focusLocation: place.location,
        focusRequest: Date.now(),
      },
    });
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.md, backgroundColor: colors.background }}>
        <View style={[styles.detailTopBar, { width: contentWidth, gap: spacing.md }]}>
          <IconButton
            accessibilityLabel={t("common.back")}
            icon={<ChevronLeft size={26} />}
            onPress={() => navigation.goBack()}
            size={56}
            radius={22}
          />
          <View style={{ flex: 1, gap: 2 }}>
          <MixedLanguageText
            numberOfLines={2}
            weight="bold"
            style={{ color: colors.text, fontSize: typography.size.xl, textAlign: "center" }}
          >
            {title}
          </MixedLanguageText>
          {place.needsPhotoVerification ? (
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs, textAlign: "center" }}>{t("add.manualLabel")}</Text>
          ) : null}
          </View>
          <IconButton
            accessibilityLabel={t("common.details")}
            icon={<MoreVertical size={24} />}
            onPress={() => setIsMenuOpen(true)}
            size={56}
            radius={22}
            tone="ghost"
          />
        </View>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { padding: spacing.md, gap: spacing.md }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ width: contentWidth }}
          contentContainerStyle={{ gap: spacing.sm }}
        >
          {place.photos.map((uri) => (
            <Pressable key={uri} onPress={() => setPreviewPhotoUri(uri)}>
              <Image
                source={{ uri }}
                style={[styles.heroImage, { width: contentWidth, height: heroHeight, borderRadius: radius.lg }]}
                transition={200}
              />
            </Pressable>
          ))}
        </ScrollView>
        {showClosedWarning ? (
          <View
            style={[
              styles.warning,
              {
                backgroundColor: colors.warningSoft,
                borderColor: colors.warning,
                borderRadius: radius.lg,
                padding: spacing.md,
                gap: spacing.sm,
                shadowColor: colors.shadow,
              },
              elevation.soft,
            ]}
          >
            <View style={[styles.warningTitle, { gap: spacing.sm }]}>
              <AlertTriangle size={18} color={colors.warning} />
              <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}>
                {t("details.closedWarningTitle")}
              </Text>
            </View>
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm }}>
              {t("details.closedWarningBody")}
            </Text>
            <Button title={t("details.openAnyway")} onPress={() => openLocationInMaps(place.location)} variant="secondary" />
          </View>
        ) : null}
        <View style={[styles.chips, { width: contentWidth, gap: spacing.sm }]}>
          {categoryLabels.map((category) => (
            <View
              key={`category-${category}`}
              style={[
                styles.categoryPill,
                { backgroundColor: colors.categorySoft, borderColor: colors.categoryBorder, borderRadius: radius.lg },
              ]}
            >
              <FileText size={15} color={colors.category} />
              <MixedLanguageText
                numberOfLines={2}
                weight="semiBold"
                style={[
                  styles.categoryPillText,
                  { color: colors.category, fontSize: typography.size.xs, lineHeight: typography.size.xs + 4 },
                ]}
              >
                {category}
              </MixedLanguageText>
            </View>
          ))}
          {tagLabels.map((tag) => (
            <View
              key={`tag-${tag}`}
              style={[styles.categoryPill, { backgroundColor: colors.tagSoft, borderColor: colors.tagBorder, borderRadius: radius.lg }]}
            >
              <Tag size={15} color={colors.tag} />
              <MixedLanguageText
                numberOfLines={2}
                weight="semiBold"
                style={[styles.categoryPillText, { color: colors.tag, fontSize: typography.size.xs, lineHeight: typography.size.xs + 4 }]}
              >
                {tag}
              </MixedLanguageText>
            </View>
          ))}
        </View>
        <View style={[styles.actionWrap, { width: contentWidth, gap: spacing.sm }]}>
          {phoneNumbers.map((phoneNumber) => {
            const displayNumber = formatPhoneNumberForDisplay(phoneNumber, phoneCountryCode);
            const showWhatsApp = canUseWhatsAppNumber(phoneNumber, phoneCountryCode);
            return (
              <View key={phoneNumber} style={styles.phoneRowShell}>
                <View
                  style={[
                    styles.phoneActionRow,
                    {
                      backgroundColor: colors.surfaceGlass,
                      borderColor: colors.glassBorder,
                      borderRadius: radius.lg,
                      gap: spacing.sm,
                      padding: spacing.xs,
                      shadowColor: colors.shadow,
                    },
                    elevation.soft,
                  ]}
                >
                  <Phone size={20} color={colors.primary} />
                  <Text numberOfLines={1} style={{ color: colors.text, fontFamily: font.medium, fontSize: typography.size.sm, flex: 1 }}>
                    {displayNumber}
                  </Text>
                  <IconButton
                    accessibilityLabel={t("details.callNumber", { number: displayNumber })}
                    hitSlop={6}
                    icon={<Phone size={18} />}
                    onPress={() => openTelUrl(displayNumber)}
                    size={44}
                    radius={radius.md}
                  />
                  {showWhatsApp ? (
                    <IconButton
                      accessibilityLabel={t("details.whatsAppNumber", { number: displayNumber })}
                      hitSlop={6}
                      icon={<WhatsAppIcon size={20} />}
                      onPress={() => openWhatsAppNumber(phoneNumber, phoneCountryCode)}
                      size={44}
                      radius={radius.md}
                      tone="success"
                    />
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
        {menuPhotos.length ? (
          <View style={{ width: contentWidth, gap: spacing.sm }}>
            <View style={[styles.sectionTitle, { gap: spacing.sm }]}>
              <FileText size={18} color={colors.text} />
              <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}>{t("add.menuPriceList")}</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              {menuPhotos.map((uri) => (
                <Pressable key={uri} onPress={() => setPreviewPhotoUri(uri)}>
                  <Image source={{ uri }} style={[styles.menuImage, { borderRadius: radius.lg }]} transition={200} />
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
        {place.workingHours?.open || place.workingHours?.close ? (
          <Text style={{ color: isOpen ? colors.success : colors.warning, fontFamily: font.semiBold, fontSize: typography.size.md }}>
            {isOpen ? t("common.open") : t("common.closed")} · {place.workingHours.open} - {place.workingHours.close}
          </Text>
        ) : null}
        <View style={[styles.ratingPanel, { width: contentWidth, gap: spacing.sm }]}>
          {saveError ? (
            <Text style={{ color: colors.warning, fontFamily: font.medium, fontSize: typography.size.sm }}>{saveError}</Text>
          ) : null}
          <View
            style={[
              styles.ratingCard,
              {
                backgroundColor: colors.surfaceGlass,
                borderColor: colors.glassBorder,
                borderRadius: radius.lg,
                padding: spacing.sm,
                shadowColor: colors.shadow,
              },
              elevation.soft,
            ]}
          >
            <View style={styles.ratingHeader}>
              <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm, flex: 1 }}>
                {t("details.ratingQuality")}
              </Text>
              {ratingQuality !== undefined ? (
                <IconButton
                  accessibilityLabel={t("details.clearRating")}
                  hitSlop={8}
                  icon={<X size={13} />}
                  onPress={async () => {
                    if (!await confirmDelete(t, t("details.ratingQuality"))) return;
                    setRatingQuality(undefined);
                    savePrivateFields(undefined, ratingPrice);
                  }}
                  size={22}
                  radius={radius.pill}
                  tone="ghost"
                />
              ) : null}
            </View>
            <RatingStars
              accessibilityLabel={t("details.ratingQuality")}
              size={19}
              touchSize={32}
              value={ratingQuality}
              onChange={async (value) => {
                const nextValue = normalizeRating(value);
                setRatingQuality(nextValue);
                savePrivateFields(nextValue, ratingPrice);
              }}
            />
          </View>
          <View
            style={[
              styles.ratingCard,
              {
                backgroundColor: colors.surfaceGlass,
                borderColor: colors.glassBorder,
                borderRadius: radius.lg,
                padding: spacing.sm,
                shadowColor: colors.shadow,
              },
              elevation.soft,
            ]}
          >
            <View style={styles.ratingHeader}>
              <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm, flex: 1 }}>
                {t("details.ratingPrice")}
              </Text>
              {ratingPrice !== undefined ? (
                <IconButton
                  accessibilityLabel={t("details.clearRating")}
                  hitSlop={8}
                  icon={<X size={13} />}
                  onPress={async () => {
                    if (!await confirmDelete(t, t("details.ratingPrice"))) return;
                    setRatingPrice(undefined);
                    savePrivateFields(ratingQuality, undefined);
                  }}
                  size={22}
                  radius={radius.pill}
                  tone="ghost"
                />
              ) : null}
            </View>
            <RatingStars
              accessibilityLabel={t("details.ratingPrice")}
              size={19}
              touchSize={32}
              value={ratingPrice}
              onChange={async (value) => {
                const nextValue = normalizeRating(value);
                setRatingPrice(nextValue);
                savePrivateFields(ratingQuality, nextValue);
              }}
            />
          </View>
        </View>
        <View style={[styles.bottomActions, { width: contentWidth, gap: spacing.sm }]}>
          <Button
            title={t("details.showOnAppMap")}
            onPress={showOnAppMap}
            variant="secondary"
            icon={<MapPinned size={18} color={colors.primary} />}
            style={styles.halfActionButton}
          />
          <Button
            title={t("details.openMaps")}
            onPress={openMaps}
            icon={<ExternalLink size={18} color={colors.primary} />}
            style={styles.halfActionButton}
          />
        </View>
      </ScrollView>
      <Modal visible={isMenuOpen} transparent animationType="fade" onRequestClose={() => setIsMenuOpen(false)}>
        <View style={[styles.menuOverlay, { paddingTop: insets.top + 96 }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setIsMenuOpen(false)} />
          <View
            style={[
              styles.overflowMenu,
              {
                backgroundColor: colors.backgroundAlt,
                borderColor: colors.glassBorder,
                borderRadius: radius.lg,
                shadowColor: colors.shadow,
              },
              elevation.raised,
            ]}
          >
            <MenuItem
              title={t("details.notes")}
              onPress={() => {
                setIsMenuOpen(false);
                setIsNotesOpen(true);
              }}
              icon={<NotebookPen size={17} color={colors.primary} />}
            />
            <MenuItem
              title={t("details.shareWhatsApp")}
              onPress={share}
              loading={sharing}
              icon={<Send size={17} color={colors.secondary} />}
            />
            <MenuItem
              title={t("common.edit")}
              onPress={() => {
                setIsMenuOpen(false);
                navigation.navigate("Tabs", { screen: "AddPlace", params: { placeId: place.id, returnTo: route.params.returnTo } });
              }}
              icon={<Edit3 size={17} color={colors.primary} />}
            />
            <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.glassBorder, marginVertical: 3 }} />
            <MenuItem
              title={t("common.delete")}
              onPress={async () => {
                if (!await confirmDelete(t, place.name || t("appName"))) return;
                setIsMenuOpen(false);
                try {
                  await deletePlace(place.id);
                } catch {
                  setSaveError(t("details.saveFailed"));
                  return;
                }
                navigation.goBack();
              }}
              destructive
              icon={<Trash size={17} color={colors.danger} />}
            />
          </View>
        </View>
        <ConfirmationDialog active={isMenuOpen} />
      </Modal>
      <Modal visible={isNotesOpen} transparent animationType="fade" onRequestClose={() => setIsNotesOpen(false)}>
        <View style={[styles.notesOverlay, { backgroundColor: colors.overlayStrong }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setIsNotesOpen(false)} />
          <View
            style={[
              styles.notesPanel,
              {
                backgroundColor: colors.surfaceGlassStrong,
                borderColor: colors.glassBorder,
                borderRadius: radius.lg,
                shadowColor: colors.shadow,
              },
              elevation.raised,
            ]}
          >
            <View style={styles.notesHeader}>
              <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.lg }}>{t("details.notes")}</Text>
              <IconButton
                accessibilityLabel={t("common.cancel")}
                hitSlop={8}
                icon={<X size={20} />}
                onPress={() => setIsNotesOpen(false)}
                size={38}
                radius={radius.md}
                tone="ghost"
              />
            </View>
            <InputField
              value={note}
              onChangeText={setNote}
              placeholder={t("details.privateNote")}
              multiline
              wrapperStyle={styles.noteEditorField}
            />
            <InputField
              value={publicNote}
              onChangeText={setPublicNote}
              placeholder={t("details.publicNote")}
              multiline
              wrapperStyle={styles.noteEditorField}
            />
            <Button title={t("common.save")} onPress={saveNotes} style={styles.menuActionButton} />
          </View>
        </View>
        <ConfirmationDialog active={isNotesOpen} />
      </Modal>
      <ZoomablePhotoModal uri={previewPhotoUri} onClose={() => setPreviewPhotoUri(undefined)} />
    </SafeAreaView>
  );
}

function MenuItem({ title, icon, onPress, loading = false, destructive = false }: {
  title: string; icon: ReactNode; onPress: () => void; loading?: boolean; destructive?: boolean;
}) {
  const { colors, typography, radius } = useTheme();
  const { i18n } = useTranslation();
  const rtl = i18n.language === "ar";
  const font = rtl ? typography.fonts.ar : typography.fonts.en;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading} onPress={onPress} style={({ pressed }) => [styles.menuItem, {
        flexDirection: rtl ? "row-reverse" : "row", borderRadius: radius.xs,
        backgroundColor: pressed ? colors.surface : "transparent", opacity: loading ? 0.6 : 1,
      }]}>
      {loading ? <ActivityIndicator size="small" color={colors.secondary} /> : icon}
      <Text style={{ flex: 1, color: destructive ? colors.danger : colors.text, fontFamily: font.semiBold,
        fontSize: typography.size.sm, textAlign: rtl ? "right" : "left" }}>{title}</Text>
    </Pressable>
  );
}

function getOpenState(open?: string, close?: string) {
  if (!open || !close) {
    return false;
  }
  const [openHour, openMinute] = open.split(":").map(Number);
  const [closeHour, closeMinute] = close.split(":").map(Number);
  if ([openHour, openMinute, closeHour, closeMinute].some(Number.isNaN)) {
    return false;
  }
  const now = new Date();
  const current = now.getHours() * 60 + now.getMinutes();
  return current >= openHour * 60 + openMinute && current <= closeHour * 60 + closeMinute;
}

function normalizeRating(value?: number) {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }
  return Math.min(5, Math.max(0, Math.round(value * 2) / 2));
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    paddingBottom: 80,
    alignItems: "center",
  },
  detailTopBar: {
    flexDirection: "row",
    alignItems: "center",
  },

  heroImage: {
    overflow: "hidden",
  },
  menuImage: {
    width: 220,
    height: 300,
  },
  actionWrap: {
    alignItems: "flex-start",
    flexDirection: "row",
    flexWrap: "wrap",
  },
  bottomActions: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  compactActionButton: {
    alignSelf: "flex-start",
    maxWidth: "100%",
  },
  bottomActionButton: {
    minWidth: 132,
    flexGrow: 1,
    flexShrink: 1,
  },
  fullActionButton: {
    width: "100%",
  },
  halfActionButton: {
    flexBasis: "48%",
    flexGrow: 1,
    minWidth: 0,
  },
  phoneActionRow: {
    width: "100%",
    minHeight: 50,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
  },
  phoneRowShell: {
    position: "relative",
    // One phone number per line. Without an explicit width the shell (and the
    // row it wraps) shrink to their content inside the wrapping action row:
    // the number text collapses to nothing and the card stretches vertically
    // around a single centred cluster of icons.
    width: "100%",
  },

  categoryPill: {
    minHeight: 32,
    minWidth: 0,
    maxWidth: "100%",
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
    alignSelf: "flex-start",
  },
  categoryPillText: {
    flexShrink: 1,
  },
  sectionTitle: {
    flexDirection: "row",
    alignItems: "center",
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  warning: {
    borderWidth: 1,
  },
  ratingPanel: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  ratingCard: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    gap: 7,
    alignItems: "center",
    minHeight: 86,
    position: "relative",
  },

  ratingHeader: {
    width: "100%",
    minHeight: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },

  ratingColumn: {
    flex: 1,
    gap: 10,
  },
  ratingDivider: {
    width: StyleSheet.hairlineWidth,
    marginHorizontal: 12,
  },
  warningTitle: {
    flexDirection: "row",
    alignItems: "center",
  },
  menuOverlay: {
    flex: 1,
    paddingHorizontal: 18,
    alignItems: "flex-end",
  },
  overflowMenu: {
    width: 240,
    maxWidth: "100%",
    borderWidth: 1,
    padding: 6,
    gap: 2,
  },
  menuItem: { minHeight: 46, paddingHorizontal: 12, paddingVertical: 10, alignItems: "center", gap: 10 },
  menuActionButton: {
    width: "100%",
  },
  notesOverlay: {
    flex: 1,
    padding: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  notesPanel: {
    width: "100%",
    maxWidth: 430,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  notesHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  noteEditorField: {
    width: "100%",
    minHeight: 96,
    borderRadius: 20,
    alignItems: "flex-start",
    paddingTop: 6,
  },
});

function getPlaceBilingualCategoryLabels(place: Parameters<typeof getPlaceDirectoryCategoryTerms>[0], limit: number) {
  return getPlaceDirectoryCategoryTerms(place)
    .map((term) => getCategoryBilingualLabel(term))
    .filter(Boolean)
    .slice(0, limit);
}

function getPlaceBilingualTagLabels(place: Parameters<typeof getPlaceDirectoryTagTerms>[0], limit: number) {
  return getPlaceDirectoryTagTerms(place)
    .map((term) => getCategoryBilingualLabel(term) || getCategoryDisplayLabel(term, "en"))
    .filter(Boolean)
    .slice(0, limit);
}
