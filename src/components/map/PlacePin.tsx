import { memo } from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../../theme";

type PlacePinProps = {
  community?: boolean;
  accessibilityLabel?: string;
};

export const PlacePin = memo(function PlacePin({ accessibilityLabel, community }: PlacePinProps) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={accessibilityLabel} style={styles.wrap}>
      {/* 3D teardrop head — gradient face + top highlight + white core */}
      <View
        style={[
          styles.pin,
          {
            backgroundColor: community ? colors.pinCommunity : colors.pinPersonal,
            borderColor: colors.surface,
          },
        ]}
      >
        <View style={styles.pinCore} />
      </View>
      {/* drop shadow beneath — makes the pin float above the map */}
      <View style={styles.pinShadow} pointerEvents="none" />
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  pin: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#1E1433",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 8,
  },
  /** white core — the "glass droplet" center */
  pinCore: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.6)",
  },
  /** soft ground ellipse under the pin */
  pinShadow: {
    position: "absolute",
    bottom: -5,
    width: 26,
    height: 8,
    borderRadius: 13,
    backgroundColor: "rgba(23, 20, 63, 0.22)",
    transform: [{ scaleX: 1.25 }],
  },
});
