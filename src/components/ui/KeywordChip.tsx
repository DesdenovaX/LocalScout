import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../../theme";
import { MixedLanguageText } from "./MixedLanguageText";

type KeywordChipProps = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  compact?: boolean;
  tone?: "category" | "tag" | "neutral";
  stacked?: boolean;
};

export const KeywordChip = memo(function KeywordChip({ label, selected, onPress, compact, tone = "neutral", stacked }: KeywordChipProps) {
  const { colors, typography, spacing, radius, elevation3d } = useTheme();
  const palette = getChipPalette(colors, tone, selected);
  const labelParts = stacked ? splitBilingualLabel(label) : [label];

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: palette.background,
          borderColor: palette.border,
          paddingHorizontal: compact ? 6 : spacing.md,
          paddingVertical: compact ? 2 : spacing.sm,
          borderRadius: stacked ? radius.md : radius.pill,
          opacity: pressed ? 0.75 : 1,
          transform: [{ translateY: pressed ? 1 : 0 }, { scale: pressed ? 0.97 : 1 }],
          shadowColor: colors.shadow,
          shadowOpacity: pressed ? 0.04 : elevation3d.resting.shadowOpacity * 0.5,
          shadowRadius: pressed ? 3 : 8,
          shadowOffset: { width: 0, height: pressed ? 1 : 4 },
          elevation: pressed ? 1 : 3,
        },
      ]}
    >
      {labelParts.length > 1 ? (
        <View style={styles.stackedText}>
          {labelParts.map((part, index) => (
            <MixedLanguageText
              key={`${part}-${index}`}
              numberOfLines={1}
              weight={index === 0 ? "medium" : "regular"}
              style={{ color: palette.text, fontSize: index === 0 ? typography.size.sm : typography.size.xs }}
            >
              {part}
            </MixedLanguageText>
          ))}
        </View>
      ) : (
        <MixedLanguageText numberOfLines={1} weight="medium" style={{ color: palette.text, fontSize: compact ? 10.5 : typography.size.sm }}>
          {label}
        </MixedLanguageText>
      )}
    </Pressable>
  );
});

function getChipPalette(colors: ReturnType<typeof useTheme>["colors"], tone: NonNullable<KeywordChipProps["tone"]>, selected?: boolean) {
  if (tone === "tag") {
    return {
      background: selected ? colors.tagGlass : colors.tagSoft,
      border: selected ? colors.tag : colors.tagBorder,
      text: colors.tag,
    };
  }
  if (tone === "category") {
    return {
      background: selected ? colors.categoryGlass : colors.categorySoft,
      border: selected ? colors.category : colors.categoryBorder,
      text: colors.category,
    };
  }
  return {
    background: selected ? colors.primaryGlass : colors.surfaceGlass,
    border: selected ? colors.primary : colors.border,
    text: selected ? colors.primary : colors.text,
  };
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  stackedText: {
    gap: 2,
  },
});

function splitBilingualLabel(label: string) {
  const parts = label
    .split(/\s+\/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length >= 2 ? parts.slice(0, 2) : [label];
}
