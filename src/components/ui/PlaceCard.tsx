import { memo, useState } from "react";
import { GestureResponderEvent, Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { FileText, MapPin, Phone, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Place } from "../../types/place";
import { useTheme } from "../../theme";
import { KeywordChip } from "./KeywordChip";
import { WhatsAppIcon } from "./WhatsAppIcon";
import { RatingStars } from "./RatingStars";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { getPlaceDisplayName } from "../../services/placeLabels";
import { getCategoryBilingualLabel, getCategoryDisplayLabel } from "../../services/categoryLabels";
import { canUseWhatsAppNumber, formatPhoneNumberForDisplay, getPlacePhoneNumbers } from "../../services/placePhones";
import { openTelUrl, openWhatsAppNumber } from "../../services/linking";

type PlaceCardProps = {
  place: Place;
  distance?: number;
  compact?: boolean;
  onPress?: () => void;
};

export const PlaceCard = memo(function PlaceCard({ compact, place, distance, onPress }: PlaceCardProps) {
  const { colors, typography, spacing, radius, elevation, elevation3d } = useTheme();
  const { t, i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const title = getPlaceDisplayName(place, t("directory.unnamedPlace"));
  const categoryLabels = getPlaceBilingualCategoryLabels(place, compact ? 1 : 2);
  const tagLabels = getPlaceBilingualTagLabels(place, compact ? 1 : 3);
  const phoneNumbers = getPlacePhoneNumbers(place).slice(0, 3);
  const phoneCountryCode = place.location.countryCode;
  const hasMenuPhotos = Boolean(place.menuPhotos?.length);
  const [previewPhotoUri, setPreviewPhotoUri] = useState<string | undefined>();

  const hasQualityRating = place.ratingQuality !== undefined && place.ratingQuality > 0;
  const hasPriceRating = place.ratingPrice !== undefined && place.ratingPrice > 0;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: compact ? colors.surfaceGlassStrong : colors.surfaceGlass,
          borderColor: colors.glassBorder,
          padding: compact ? 6 : spacing.md,
          gap: compact ? 8 : spacing.md,
          opacity: pressed ? 0.82 : 1,
          borderRadius: compact ? radius.md : radius.lg,
          shadowColor: compact ? colors.glow : colors.shadow,
          transform: [{ translateY: pressed ? 1 : 0 }, { scale: pressed ? 0.99 : 1 }],
          // Premium depth: the single card face compresses into its soft shadow on press.
          shadowOpacity: pressed
            ? compact
              ? 0.06
              : 0.05
            : compact
              ? elevation3d.resting.shadowOpacity
              : elevation3d.resting.shadowOpacity,
          shadowRadius: pressed ? (compact ? 8 : 10) : compact ? elevation3d.resting.shadowRadius : elevation3d.resting.shadowRadius,
        },
        compact ? elevation.raised : elevation.soft,
      ]}
    >
      {place.photos[0] ? (
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel={t("details.viewPhoto")}
          onPress={(event) => {
            event.stopPropagation();
            setPreviewPhotoUri(place.photos[0]);
          }}
        >
          <Image source={{ uri: place.photos[0] }} style={[styles.thumbnail, compact && styles.thumbnailCompact]} />
        </Pressable>
      ) : (
        <View style={[styles.thumbnail, compact && styles.thumbnailCompact, { backgroundColor: colors.elevatedGlass }]} />
      )}
      <View style={[styles.content, { gap: compact ? 3 : spacing.sm }]}>
        <Text
          numberOfLines={compact ? 1 : 2}
          style={{
            color: colors.text,
            fontFamily: font.semiBold,
            fontSize: compact ? 14 : typography.size.md,
            lineHeight: compact ? 17 : undefined,
          }}
        >
          {title}
        </Text>
        {typeof distance === "number" || hasMenuPhotos ? (
          <View style={[styles.metaRow, { gap: spacing.sm }]}>
            {typeof distance === "number" ? (
              <View style={[styles.row, { gap: spacing.xs }]}>
                <MapPin size={compact ? 14 : 16} color={colors.textMuted} />
                <Text
                  style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: compact ? typography.size.xs : typography.size.sm }}
                >
                  {formatDistance(distance)}
                </Text>
              </View>
            ) : null}
            {hasMenuPhotos ? (
              <View
                style={[
                  styles.menuIndicator,
                  { borderColor: colors.borderStrong, backgroundColor: colors.primaryGlass, borderRadius: radius.sm, gap: 4 },
                ]}
              >
                <FileText size={compact ? 12 : 14} color={colors.primary} />
                {!compact ? (
                  <Text style={{ color: colors.primary, fontFamily: font.medium, fontSize: typography.size.xs }}>
                    {t("add.menuPriceList")}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {!compact && (hasQualityRating || hasPriceRating) && (
          <View style={[styles.ratingRow, { gap: spacing.md }]}>
            {hasQualityRating ? (
              <View style={[styles.row, { gap: spacing.xs }]}>
                <Text style={{ color: colors.textMuted, fontFamily: font.medium, fontSize: typography.size.xs }}>
                  {t("details.quality")}:
                </Text>
                <RatingStars value={place.ratingQuality} size={compact ? 11 : 13} readOnly />
              </View>
            ) : null}
            {hasPriceRating ? (
              <View style={[styles.row, { gap: spacing.xs }]}>
                <Text style={{ color: colors.textMuted, fontFamily: font.medium, fontSize: typography.size.xs }}>
                  {t("details.price")}:
                </Text>
                <RatingStars value={place.ratingPrice} size={compact ? 11 : 13} readOnly />
              </View>
            ) : null}
          </View>
        )}
        <View style={[styles.chips, compact && styles.chipsCompact, { gap: compact ? 4 : spacing.xs }]}>
          {categoryLabels.map((category) => (
            <KeywordChip key={`category-${category}`} compact={compact} label={category} tone="category" />
          ))}
          {tagLabels.map((tag) => (
            <KeywordChip key={`tag-${tag}`} compact={compact} label={tag} tone="tag" />
          ))}
        </View>
        {!compact &&
          phoneNumbers.map((phoneNumber) => {
            const displayNumber = formatPhoneNumberForDisplay(phoneNumber, phoneCountryCode);
            const showWhatsApp = canUseWhatsAppNumber(phoneNumber, phoneCountryCode);
            return (
              <View key={phoneNumber} style={[styles.phoneRow, { gap: spacing.xs }]}>
                <Text
                  style={{ color: colors.textMuted, fontFamily: font.medium, fontSize: compact ? typography.size.xs : typography.size.sm }}
                >
                  {displayNumber}
                </Text>
                <IconButton
                  accessibilityLabel={t("details.callNumber", { number: displayNumber })}
                  hitSlop={8}
                  icon={<Phone size={22} />}
                  onPress={(event?: GestureResponderEvent) => {
                    event?.stopPropagation();
                    void openTelUrl(displayNumber);
                  }}
                  size={44}
                  radius={16}
                />
                {showWhatsApp ? (
                  <IconButton
                    accessibilityLabel={t("details.whatsAppNumber", { number: displayNumber })}
                    hitSlop={8}
                    icon={<WhatsAppIcon size={24} />}
                    onPress={(event?: GestureResponderEvent) => {
                      event?.stopPropagation();
                      void openWhatsAppNumber(phoneNumber, phoneCountryCode);
                    }}
                    size={44}
                    radius={16}
                    tone="success"
                  />
                ) : null}
              </View>
            );
          })}
        {!compact && hasMenuPhotos ? (
          <Button
            title={t("add.menuPriceList")}
            icon={<FileText size={15} />}
            onPress={(event?: GestureResponderEvent) => {
              event?.stopPropagation();
              onPress?.();
            }}
            style={styles.menuButton}
            variant="ghost"
            compact
          />
        ) : null}
      </View>
      <Modal visible={Boolean(previewPhotoUri)} transparent animationType="fade" onRequestClose={() => setPreviewPhotoUri(undefined)}>
        <View style={[styles.previewOverlay, { backgroundColor: colors.overlayStrong }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPreviewPhotoUri(undefined)} />
          {previewPhotoUri ? <Image source={{ uri: previewPhotoUri }} resizeMode="contain" style={styles.previewImage} /> : null}
          <IconButton
            accessibilityLabel={t("common.cancel")}
            icon={<X size={24} />}
            onPress={() => setPreviewPhotoUri(undefined)}
            size={48}
            radius={24}
            style={styles.previewCloseButton}
            tone="ghost"
          />
        </View>
      </Modal>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    flexDirection: "row",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
  },

  thumbnail: {
    width: 76,
    height: 76,
    borderRadius: 16,
  },
  thumbnailCompact: {
    width: 58,
    height: 58,
    borderRadius: 14,
  },
  content: {
    flex: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
  },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
  },
  menuButton: {
    alignSelf: "flex-start",
  },
  menuIndicator: {
    minHeight: 24,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  chipsCompact: {
    maxHeight: 26,
    alignItems: "flex-start",
    overflow: "hidden",
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
  },
  previewOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  previewImage: {
    width: "96%",
    height: "82%",
  },
  previewCloseButton: {
    position: "absolute",
    top: 48,
    right: 18,
  },
});

function getPlaceBilingualCategoryLabels(place: Place, limit: number) {
  return place.categories
    .map((term) => getCategoryBilingualLabel(term))
    .filter(Boolean)
    .slice(0, limit);
}

function getPlaceBilingualTagLabels(place: Place, limit: number) {
  return place.keywords
    .map((term) => getCategoryBilingualLabel(term) || getCategoryDisplayLabel(term, "en"))
    .filter(Boolean)
    .slice(0, limit);
}

function formatDistance(distance: number) {
  if (distance >= 1000) {
    return `${(distance / 1000).toFixed(distance >= 10_000 ? 0 : 1)} km`;
  }
  return `${Math.round(distance)} m`;
}
