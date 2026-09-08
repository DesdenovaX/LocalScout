import { ReactNode, useState } from "react";
import { StyleProp, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { useTheme } from "../../theme";

type InputFieldProps = TextInputProps & {
  left?: ReactNode;
  right?: ReactNode;
  outerStyle?: StyleProp<ViewStyle>;
  wrapperStyle?: StyleProp<ViewStyle>;
};

/**
 * InputField — the "Modern Premium + 3D" field primitive.
 *
 * Fields read as a small 3D well:
 *  - Recessed at rest (lower elevation + subtle border)
 *  - Lifts & glows on focus (field rises out of the surface while typing)
 *  - No separate shelf View; real Android renders those as hard bars
 *
 * Upgrade is app-wide: every screen that uses InputField gets the treatment.
 */
export function InputField({ left, right, style, outerStyle, wrapperStyle, onFocus, onBlur, ...props }: InputFieldProps) {
  const { colors, typography, spacing, radius, elevation3d } = useTheme();
  const { i18n } = useTranslation();
  const [focused, setFocused] = useState(false);
  const font = i18n.language === "ar" ? typography.fonts.ar.regular : typography.fonts.en.regular;
  const direction = i18n.language === "ar" ? "rtl" : "ltr";
  const textAlign = direction === "rtl" ? "right" : "left";

  return (
    <View style={[styles.outer, outerStyle]}>
      <View
        style={[
          styles.wrapper,
          {
            backgroundColor: colors.input,
            borderColor: focused ? colors.primary : colors.borderStrong,
            paddingHorizontal: spacing.md,
            gap: spacing.sm,
            borderRadius: radius.pill,
            shadowColor: focused ? colors.glow : colors.shadow,
            shadowOpacity: focused ? elevation3d.fieldFocused.shadowOpacity : elevation3d.field.shadowOpacity,
            shadowRadius: focused ? elevation3d.fieldFocused.shadowRadius : elevation3d.field.shadowRadius,
            shadowOffset: focused ? elevation3d.fieldFocused.shadowOffset : elevation3d.field.shadowOffset,
            transform: [{ translateY: focused ? -1 : 0 }, { scale: focused ? 1.01 : 1 }],
            elevation: focused ? elevation3d.fieldFocused.elevation : elevation3d.field.elevation,
          },
          wrapperStyle,
        ]}
      >
        {left}
        <TextInput
          maxFontSizeMultiplier={1}
          placeholderTextColor={colors.textMuted}
          textAlign={textAlign}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            {
              color: colors.text,
              fontFamily: font,
              fontSize: typography.size.md,
              writingDirection: direction,
            },
            style,
          ]}
          {...props}
        />
        {right}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: "relative",
  },
  wrapper: {
    minHeight: 58,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    overflow: "visible",
  },
  input: {
    flex: 1,
    minHeight: 54,
    letterSpacing: 0,
  },
});
