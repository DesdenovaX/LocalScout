import { cloneElement, isValidElement, ReactElement, ReactNode } from "react";
import { ActivityIndicator, ColorValue, Pressable, StyleSheet, Text, View, ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { useTheme } from "../../theme";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "quiet" | "success" | "danger";

type ButtonProps = {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  compact?: boolean;
  iconOnly?: boolean;
  wrapText?: boolean;
};

/**
 * Canonical LocalScout 3D action button.
 *
 * The Pressable is the single face: one gradient, one border, one soft shadow,
 * and compressed press physics. Never add an inner rim, shelf, or socket.
 */
export function Button({
  title,
  onPress,
  variant = "primary",
  icon,
  loading,
  disabled,
  style,
  compact,
  iconOnly,
  wrapText,
}: ButtonProps) {
  const { mode, typography, spacing, radius, elevation3d } = useTheme();
  const { i18n } = useTranslation();
  const hasArabicText = /[\u0590-\u08FF]/.test(title);
  const font = i18n.language === "ar" ? typography.fonts.ar.semiBold : typography.fonts.en.semiBold;
  const palette = getButtonPalette(variant, mode);
  const textColor = palette.text;
  const iconNode = normalizeIconColor(icon, textColor);
  const restingDepth = variant === "primary" || variant === "success" || variant === "danger" ? elevation3d.fab : elevation3d.resting;

  return (
    <Pressable
      accessibilityLabel={title}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || loading) }}
      hitSlop={6}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compactButton,
        restingDepth,
        {
          borderColor: palette.border,
          borderRadius: compact ? radius.sm : radius.md,
          opacity: disabled ? 0.5 : 1,
          paddingHorizontal: compact ? spacing.md : spacing.md + 5,
          gap: compact ? spacing.xs : spacing.sm,
          shadowColor: palette.glow,
          shadowOpacity: pressed ? 0.08 : restingDepth.shadowOpacity,
          shadowRadius: pressed ? 7 : restingDepth.shadowRadius,
          elevation: pressed ? elevation3d.pressed.elevation : restingDepth.elevation,
          transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.97 : 1 }],
        },
        style,
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={palette.gradient}
        start={{ x: 0.18, y: 0 }}
        end={{ x: 0.82, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.content, wrapText && styles.wrappingContent, { gap: compact ? spacing.xs : spacing.sm }]}>
        {loading ? <ActivityIndicator color={textColor} /> : iconNode}
        {!iconOnly ? (
          <Text
            adjustsFontSizeToFit={compact}
            maxFontSizeMultiplier={1}
            minimumFontScale={compact ? 0.7 : 1}
            numberOfLines={wrapText ? undefined : compact ? 1 : 2}
            style={[
              styles.text,
              wrapText && styles.wrappingText,
              {
                color: textColor,
                fontFamily: font,
                fontSize: compact ? typography.size.xs : typography.size.sm,
                // Arabic glyphs can extend beyond Android's measured text advance.
                paddingHorizontal: hasArabicText ? 6 : 0,
                paddingVertical: hasArabicText ? 2 : 0,
                writingDirection: hasArabicText ? "rtl" : "ltr",
              },
            ]}
          >
            {title}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function normalizeIconColor(icon: ReactNode, color: string) {
  if (isValidElement(icon)) {
    return cloneElement(icon as ReactElement<{ color?: string }>, { color });
  }
  return icon;
}

type ButtonGradient = readonly [ColorValue, ColorValue, ...ColorValue[]];

type ButtonPalette = {
  gradient: ButtonGradient;
  border: string;
  glow: string;
  text: string;
};

export function getButtonPalette(variant: ButtonVariant, mode: "light" | "dark"): ButtonPalette {
  const dark = mode === "dark";
  const palettes: Record<ButtonVariant, ButtonPalette> = {
    primary: {
      gradient: dark ? ["#D8B4FE", "#B56BFF", "#7C3AED"] : ["#C084FC", "#A855F7", "#7C3AED"],
      border: dark ? "rgba(226,191,255,0.55)" : "rgba(255,255,255,0.75)",
      glow: dark ? "#B56BFF" : "#7C3AED",
      text: "#FFFFFF",
    },
    secondary: {
      gradient: dark ? ["#67E8F9", "#0891B2", "#0E7490"] : ["#7DEFFF", "#0891B2", "#0E7490"],
      border: dark ? "rgba(165,243,252,0.6)" : "rgba(255,255,255,0.72)",
      glow: "#0891B2",
      text: "#FFFFFF",
    },
    ghost: {
      gradient: dark ? ["#A78BFA", "#7C3AED", "#5B21B6"] : ["#C4B5FD", "#8B5CF6", "#7C3AED"],
      border: dark ? "rgba(221,214,254,0.52)" : "rgba(255,255,255,0.7)",
      glow: dark ? "#A78BFA" : "#7C3AED",
      text: "#FFFFFF",
    },
    quiet: {
      gradient: dark ? ["#2A1D45", "#201634", "#171025"] : ["#F5F1FF", "#EEE8FF", "#E7DEFF"],
      border: dark ? "rgba(196,181,253,0.34)" : "rgba(124,58,237,0.28)",
      glow: dark ? "#8B5CF6" : "#7C3AED",
      text: dark ? "#E9D5FF" : "#6D28D9",
    },
    success: {
      gradient: dark ? ["#86EFAC", "#22C55E", "#166534"] : ["#86EFAC", "#22C55E", "#15803D"],
      border: dark ? "rgba(187,247,208,0.58)" : "rgba(255,255,255,0.72)",
      glow: "#22C55E",
      text: "#FFFFFF",
    },
    danger: {
      gradient: dark ? ["#FDA4AF", "#F43F5E", "#9F1239"] : ["#FDA4AF", "#F43F5E", "#BE123C"],
      border: dark ? "rgba(254,205,211,0.58)" : "rgba(255,255,255,0.72)",
      glow: "#F43F5E",
      text: "#FFFFFF",
    },
  };
  return palettes[variant];
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    overflow: "hidden",
  },
  compactButton: {
    minHeight: 42,
  },
  content: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  wrappingContent: {
    flex: 1,
    minWidth: 0,
    flexDirection: "column",
  },
  text: {
    flexShrink: 1,
    textAlign: "center",
  },
  wrappingText: {
    flexShrink: 1,
  },
});
