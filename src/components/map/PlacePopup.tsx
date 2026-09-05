import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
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
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const title = getPlaceDisplayName(place, t("directory.unnamedPlace"));
  const tags = getPlaceDisplayTags(place, i18n.language, 2).join(" · ");

  const distanceLabel =
    typeof distance === "number" ? (distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`) : undefined;

  return (
    <View
      style={[
        styles.popup,
        {
          backgroundColor: colors.surfaceGlassStrong,
          borderColor: colors.glassBorder,
          borderRadius: radius.lg,
          padding: spacing.sm,
          gap: spacing.sm,
          shadowColor: colors.shadow,
          shadowOpacity: elevation3d.resting.shadowOpacity,
          shadowRadius: elevation3d.resting.shadowRadius,
        },
        elevation.raised,
      ]}
    >
      {place.photos[0] ? <Image source={{ uri: place.photos[0] }} style={[styles.image, { borderRadius: radius.md }]} /> : null}
      <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm }}>{title}</Text>
      {tags ? <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}>{tags}</Text> : null}
      {distanceLabel ? (
        <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}>{distanceLabel}</Text>
      ) : null}
      <Button title={t("common.details")} onPress={onDetails} style={styles.detailsButton} />
    </View>
  );
}

const styles = StyleSheet.create({
  popup: {
    width: 210,
    borderWidth: 1,
  },

  image: {
    width: "100%",
    height: 90,
  },
  detailsButton: {
    alignSelf: "flex-start",
  },
});
