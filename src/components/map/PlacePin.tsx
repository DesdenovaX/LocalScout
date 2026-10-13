import { memo, useMemo } from "react";
import { LinearGradient } from "expo-linear-gradient";
import { Layers3, MapPin } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";
import { getCategoryIcon } from "../../services/categoryIcons";
import { useTheme } from "../../theme";
import { getButtonPalette } from "../ui/Button";
import { getClusterPinHeight, getPlacePinDiameter } from "./pinSizing";

type PlacePinProps = {
  community?: boolean;
  accessibilityLabel?: string;
  category?: string;
  selected?: boolean;
  zoom?: number;
};

export const PlacePin = memo(function PlacePin({ accessibilityLabel, category, community, selected, zoom = 16 }: PlacePinProps) {
  const { mode } = useTheme();
  const palette = getButtonPalette(community ? "secondary" : "primary", mode);
  const Icon = useMemo(() => (category ? getCategoryIcon(category) : MapPin), [category]);
  const diameter = getPlacePinDiameter(zoom) + (selected ? 3 : 0);
  const iconBadgeSize = Math.round(diameter * 0.72);
  const iconSize = Math.max(9, Math.round(iconBadgeSize * 0.68));
  const tailSize = diameter * 0.42;
  const pinHeight = diameter + Math.max(3, Math.round(diameter * 0.16));

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessible={Boolean(accessibilityLabel)}
      style={[styles.wrap, { width: diameter, height: pinHeight }]}
    >
      <View
        style={[
          styles.pinShape,
          {
            width: diameter,
            shadowColor: palette.glow,
          },
        ]}
      >
        <View
          style={[
            styles.tail,
            {
              width: tailSize,
              height: tailSize,
              left: (diameter - tailSize) / 2,
              top: diameter * 0.65,
              borderColor: palette.border,
            },
          ]}
        >
          <LinearGradient
            colors={palette.gradient}
            start={{ x: 0.18, y: 0 }}
            end={{ x: 0.82, y: 1 }}
            style={[StyleSheet.absoluteFill, styles.tailGradient]}
          />
        </View>
        <View
          style={[
            styles.pinHead,
            {
              width: diameter,
              height: diameter,
              borderRadius: diameter / 2,
              borderColor: palette.border,
            },
          ]}
        >
          <LinearGradient
            colors={palette.gradient}
            start={{ x: 0.18, y: 0 }}
            end={{ x: 0.82, y: 1 }}
            style={[StyleSheet.absoluteFill, { borderRadius: diameter / 2 }]}
          />
          <View
            style={[
              styles.iconBadge,
              {
                width: iconBadgeSize,
                height: iconBadgeSize,
                borderRadius: iconBadgeSize / 2,
              },
            ]}
          >
            <Icon color={palette.gradient[2]} size={iconSize} strokeWidth={2.6} />
          </View>
        </View>
      </View>
    </View>
  );
});

type ClusterPinProps = {
  accessibilityLabel: string;
  countLabel: string;
  zoom: number;
};

export const ClusterPin = memo(function ClusterPin({ accessibilityLabel, countLabel, zoom }: ClusterPinProps) {
  const { mode } = useTheme();
  const palette = getButtonPalette("primary", mode);
  const height = getClusterPinHeight(zoom);

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessible
      style={[
        styles.cluster,
        {
          height,
          minWidth: height + 14,
          borderRadius: height / 2,
          borderColor: palette.border,
          shadowColor: palette.glow,
        },
      ]}
    >
      <LinearGradient
        colors={palette.gradient}
        start={{ x: 0.18, y: 0 }}
        end={{ x: 0.82, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: height / 2 }]}
      />
      <Layers3 color="#FFFFFF" size={Math.max(12, Math.round(height * 0.45))} strokeWidth={2.2} />
      <Text allowFontScaling={false} numberOfLines={1} style={styles.clusterText}>
        {countLabel}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "flex-start",
    overflow: "visible",
  },
  pinShape: {
    alignItems: "center",
    height: "100%",
    justifyContent: "flex-start",
    overflow: "visible",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 6,
  },
  tail: {
    position: "absolute",
    borderWidth: 1.5,
    borderRadius: 2,
    overflow: "hidden",
    transform: [{ rotate: "45deg" }],
  },
  tailGradient: {
    borderRadius: 2,
  },
  pinHead: {
    zIndex: 1,
    borderWidth: 1.5,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  iconBadge: {
    zIndex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.95)",
  },
  cluster: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 8,
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 6,
  },
  clusterText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
    includeFontPadding: false,
  },
});
