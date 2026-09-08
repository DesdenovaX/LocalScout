import { useMemo } from "react";
import { PanResponder, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { Star } from "lucide-react-native";
import { useTheme } from "../../theme";

type RatingStarsProps = {
  value?: number;
  onChange?: (value: number) => void;
  size?: number;
  touchSize?: number;
  readOnly?: boolean;
  accessibilityLabel?: string;
};

class RatingGestureTracker {
  private lastEmittedValue: number | undefined;

  shouldEmit(value: number) {
    if (this.lastEmittedValue === value) {
      return false;
    }
    this.lastEmittedValue = value;
    return true;
  }

  reset() {
    this.lastEmittedValue = undefined;
  }
}

export function RatingStars({ value = 0, onChange, size = 26, touchSize, readOnly = false, accessibilityLabel }: RatingStarsProps) {
  const { colors, spacing } = useTheme();
  const containerSize = readOnly ? size : Math.max(touchSize ?? 36, size);
  const ratingValue = clampRating(value);
  const starGap = spacing.xs;
  const rowWidth = containerSize * 5 + starGap * 4;

  const panResponder = useMemo(() => {
    const tracker = new RatingGestureTracker();

    const handleRowPress = (event: GestureResponderEvent) => {
      const locationX = event.nativeEvent.locationX;
      if (!Number.isFinite(locationX) || rowWidth <= 0) {
        return;
      }
      const boundedX = Math.min(rowWidth, Math.max(1, locationX));
      const nextValue = Math.min(5, Math.max(0.5, Math.ceil((boundedX / rowWidth) * 10) / 2));
      if (!tracker.shouldEmit(nextValue)) {
        return;
      }
      onChange?.(nextValue);
    };

    return PanResponder.create({
      onStartShouldSetPanResponder: () => !readOnly,
      onMoveShouldSetPanResponder: () => !readOnly,
      onPanResponderGrant: handleRowPress,
      onPanResponderMove: handleRowPress,
      onPanResponderRelease: () => tracker.reset(),
      onPanResponderTerminate: () => tracker.reset(),
    });
  }, [onChange, readOnly, rowWidth]);

  const stars = (
    <View pointerEvents="none" style={[styles.row, { gap: starGap }]}>
      {[1, 2, 3, 4, 5].map((star) => {
        const isFull = ratingValue >= star;
        const isHalf = !isFull && ratingValue >= star - 0.5;

        const starElement = (
          <View style={{ width: size, height: size, justifyContent: "center", alignItems: "center" }}>
            <Star size={size} color={colors.border} fill="transparent" />
            {isFull && (
              <View style={StyleSheet.absoluteFill}>
                <Star size={size} color={colors.warning} fill={colors.warning} />
              </View>
            )}
            {isHalf && (
              <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: size / 2, overflow: "hidden" }}>
                <Star size={size} color={colors.warning} fill={colors.warning} />
              </View>
            )}
          </View>
        );

        if (readOnly) {
          return (
            <View key={star} style={{ width: size, height: size, justifyContent: "center", alignItems: "center" }}>
              {starElement}
            </View>
          );
        }

        return (
          <View
            key={star}
            style={{
              width: containerSize,
              height: containerSize,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            {starElement}
          </View>
        );
      })}
    </View>
  );

  if (readOnly) {
    return stars;
  }

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="adjustable"
      accessibilityValue={{ now: ratingValue, min: 0, max: 5 }}
      accessibilityActions={[
        { name: "increment", label: "Add half star" },
        { name: "decrement", label: "Remove half star" },
      ]}
      onAccessibilityAction={(event) => {
        // CR-30: screen-reader users must be able to adjust the rating with
        // the standard increment/decrement actions, using the same half-star
        // step and 0..5 bounds as the gesture path.
        if (readOnly || !onChange) {
          return;
        }
        if (event.nativeEvent.actionName === "increment") {
          onChange(Math.min(5, ratingValue + 0.5));
        } else if (event.nativeEvent.actionName === "decrement") {
          onChange(Math.max(0, ratingValue - 0.5));
        }
      }}
      {...panResponder.panHandlers}
      style={{ width: rowWidth, minHeight: containerSize, justifyContent: "center" }}
    >
      {stars}
    </View>
  );
}

function clampRating(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(5, Math.max(0, value));
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
});
