import { cloneElement, isValidElement, ReactElement, ReactNode } from "react";
import { Pressable, PressableProps, StyleProp, StyleSheet, ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "../../theme";
import { ButtonVariant, getButtonPalette } from "./Button";

type IconButtonProps = {
  accessibilityLabel: string;
  icon: ReactNode;
  onPress?: PressableProps["onPress"];
  onLongPress?: PressableProps["onLongPress"];
  disabled?: boolean;
  tone?: ButtonVariant;
  size?: number;
  radius?: number;
  hitSlop?: number;
  style?: StyleProp<ViewStyle>;
};

/** Map-control visual language for standalone icon actions across the app. */
export function IconButton({
  accessibilityLabel,
  icon,
  onPress,
  onLongPress,
  disabled = false,
  tone = "primary",
  size = 42,
  radius = 14,
  hitSlop = 8,
  style,
}: IconButtonProps) {
  const { mode, elevation3d } = useTheme();
  const palette = getButtonPalette(tone, mode);
  const iconNode = normalizeIconColor(icon, palette.text);

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={hitSlop}
      onLongPress={onLongPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.face,
        elevation3d.fab,
        {
          width: size,
          height: size,
          borderRadius: radius,
          borderColor: palette.border,
          opacity: disabled ? 0.5 : 1,
          shadowColor: palette.glow,
          shadowOpacity: pressed ? 0.08 : 0.28,
          shadowRadius: pressed ? 6 : 14,
          elevation: pressed ? elevation3d.pressed.elevation : 10,
          transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.95 : 1 }],
        },
        style,
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={palette.gradient}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {iconNode}
    </Pressable>
  );
}

function normalizeIconColor(icon: ReactNode, color: string) {
  if (isValidElement(icon)) {
    return cloneElement(icon as ReactElement<{ color?: string }>, { color });
  }
  return icon;
}

const styles = StyleSheet.create({
  face: {
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
});
