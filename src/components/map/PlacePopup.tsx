import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { MapPin } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Place } from "../../types/place";
import { useTheme } from "../../theme";
import { Button } from "../ui/Button";
import { getPlaceDisplayName, getPlaceDisplayTags } from "../../services/placeLabels";

type PlacePopupProps = {
  place: Place;
  distance?: number;
  onDetails?: () => void;
};

export function PlacePopup({ place, distance, onDetails }: PlacePopupProps) {
  const { colors, typography, spacing, radius, elevation, elevation3d } = useTheme();
  const { t, i18n } = useTranslation();
  const { width: screenWidth } = useWindowDimensions();
  const isRtl = i18n.dir() === "rtl";
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const title = getPlaceDisplayName(place, t("directory.unnamedPlace"));
  const tags = getPlaceDisplayTags(place, i18n.language, 2).join(" · ");
  const popupWidth = Math.min(320, screenWidth - 48);

  const distanceLabel =
    typeof distance === "number" ? (distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`) : undefined;

  return (
    <View
      style={[
        styles.popup,
        {
          width: popupWidth,
          flexDirection: isRtl ? "row-reverse" : "row",
          backgroundColor: colors.surfaceGlassStrong,
          borderColor: colors.glassBorder,
          borderRadius: radius.lg,
          padding: spacing.sm,
          gap: spacing.md,
          shadowColor: colors.shadow,
          shadowOpacity: elevation3d.resting.shadowOpacity,
          shadowRadius: elevation3d.resting.shadowRadius,
        },
        elevation.raised,
      ]}
    >
      {place.photos[0] ? (
        <Image source={{ uri: place.photos[0] }} contentFit="cover" style={[styles.image, { borderRadius: radius.md }]} />
      ) : null}
      <View style={[styles.content, { gap: spacing.xs }]}>
        <Text
          numberOfLines={2}
          style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm, textAlign: isRtl ? "right" : "left" }}
        >
          {title}
        </Text>
        {place.needsPhotoVerification ? (
          <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs, textAlign: isRtl ? "right" : "left" }}>{t("add.manualLabel")}</Text>
        ) : null}
        {tags ? (
          <View
            style={[
              styles.categoryChip,
              {
                alignSelf: isRtl ? "flex-end" : "flex-start",
                backgroundColor: colors.elevatedGlass,
                borderColor: colors.glassBorder,
                borderRadius: radius.sm,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={{
                color: colors.textMuted,
                fontFamily: font.regular,
                fontSize: typography.size.xs,
                textAlign: isRtl ? "right" : "left",
              }}
            >
              {tags}
            </Text>
          </View>
        ) : null}
        <View style={[styles.footer, { flexDirection: isRtl ? "row-reverse" : "row", gap: spacing.xs }]}>
          {distanceLabel ? (
            <View style={[styles.distance, { flexDirection: isRtl ? "row-reverse" : "row", gap: spacing.xs }]}>
              <MapPin size={14} color={colors.primary} />
              <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}>{distanceLabel}</Text>
            </View>
          ) : (
            <View />
          )}
          <Button compact title={t("common.details")} onPress={onDetails} style={{ ...styles.detailsButton, borderRadius: radius.sm }} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  popup: {
    borderWidth: 1,
    alignItems: "stretch",
  },

  image: {
    width: 92,
    height: 108,
  },
  content: {
    flex: 1,
    minWidth: 0,
    minHeight: 108,
    justifyContent: "space-between",
  },
  categoryChip: {
    maxWidth: "100%",
    alignSelf: "flex-start",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1,
  },
  footer: {
    alignItems: "center",
    justifyContent: "space-between",
  },
  distance: {
    flexShrink: 1,
    alignItems: "center",
  },
  detailsButton: {
    minWidth: 92,
    minHeight: 38,
    height: 38,
    paddingHorizontal: 10,
  },
});
