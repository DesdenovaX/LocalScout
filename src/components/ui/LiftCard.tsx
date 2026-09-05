import { PropsWithChildren, useCallback } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { useTheme } from "../../theme";

export type LiftLevel = "card" | "fab" | "flat";

type LiftCardProps = PropsWithChildren<{
  /** Visual depth tier. `fab` = strong extension (CTA / Add button). */
  level?: LiftLevel;
  /** Radius of the card face. */
  radius?: number;
  /** Set by the parent tab button when the route is active. */
  active?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  accessibilityRole?: "button" | "tab" | "imagebutton";
  disabled?: boolean;
  style?: object;
}>;

/**
 * LiftCard — the "Modern Premium + 3D" pressable primitive.
 *
 * Sells depth with one coherent face, a soft drop shadow, and press physics.
 * A separate shelf View is intentionally forbidden: it renders as a hard rectangle
 * on real Android devices and makes one control look like stacked controls.
 *
 * Press physics with Reanimated:
 *  - pressed → translateY + scale down + shadow compresses (button "depresses")
 *  - released → springs back up with a shadow that reappears ("lifts")
 * Respects ReduceMotion.System for users with reduced-motion enabled (incl. AR/EN).
 */
export function LiftCard({
  children,
  level = "card",
  radius = 14,
  active = false,
  onPress,
  onLongPress,
  accessibilityLabel,
  accessibilityRole = "button",
  disabled = false,
  style,
}: LiftCardProps) {
  const { elevation3d } = useTheme();
  const pressedDown = useSharedValue(0);

  const pressedAnim = useCallback(() => {
    pressedDown.set(
      withSpring(1, {
        damping: 16,
        stiffness: 300,
        mass: 0.6,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [pressedDown]);

  const releasedAnim = useCallback(() => {
    pressedDown.set(
      withSpring(0, {
        damping: 14,
        stiffness: 260,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [pressedDown]);

  const faceStyle = useAnimatedStyle(() => {
    const p = pressedDown.value;
    const lift = level === "fab" ? 10 : 4;
    const downY = level === "fab" ? 5 : 3;
    const scale = 1 - p * 0.05;
    const shadowOpacity = level === "fab" ? elevation3d.fab.shadowOpacity : elevation3d.resting.shadowOpacity;
    const shadowRadius = level === "fab" ? elevation3d.fab.shadowRadius : elevation3d.resting.shadowRadius;
    return {
      transform: [{ translateY: -lift * (1 - p) + downY * p }, { scale }],
      // one coherent drop shadow below the object (never a second "button")
      shadowOpacity: shadowOpacity * (1 - p * 0.7),
      shadowRadius: shadowRadius * (1 - p * 0.55),
    };
  });

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      disabled={disabled}
      onLongPress={onLongPress}
      onPress={onPress}
      onPressIn={pressedAnim}
      onPressOut={releasedAnim}
      style={({ pressed: nativePressed }) => [styles.peek, { opacity: disabled ? 0.6 : 1 }]}
    >
      {/* One face carrying the one coherent drop shadow. */}
      <Animated.View
        style={[
          styles.face,
          {
            borderRadius: radius,
            backgroundColor: active ? undefined : "rgba(255,255,255,0.96)",
            overflow: "hidden",
          },
          faceStyle,
          style,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  peek: {
    justifyContent: "center",
    alignItems: "center",
  },

  face: {
    width: "100%",
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
});
