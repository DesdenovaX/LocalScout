import { Text, type StyleProp, type TextStyle } from "react-native";
import { useTheme } from "../../theme";

type FontWeight = "regular" | "medium" | "semiBold" | "bold";

type MixedLanguageTextProps = {
  children: string;
  numberOfLines?: number;
  style?: StyleProp<TextStyle>;
  weight?: FontWeight;
};

const ARABIC_RE = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/;

export function MixedLanguageText({ children, numberOfLines, style, weight = "medium" }: MixedLanguageTextProps) {
  const { typography } = useTheme();
  const parts = splitByScript(children);

  return (
    <Text maxFontSizeMultiplier={1} numberOfLines={numberOfLines} style={[{ backgroundColor: "transparent" }, style]}>
      {parts.map((part, index) => (
        <Text
          key={`${part}-${index}`}
          maxFontSizeMultiplier={1}
          style={{
            backgroundColor: "transparent",
            fontFamily: isArabicText(part) ? typography.fonts.ar[weight] : typography.fonts.en[weight],
          }}
        >
          {part}
        </Text>
      ))}
    </Text>
  );
}

function splitByScript(value: string) {
  if (!value) {
    return [value];
  }

  const parts: string[] = [];
  let current = "";
  let currentIsArabic = isArabicText(value[0]);

  Array.from(value).forEach((char) => {
    const charIsArabic = isArabicText(char);
    if (current && charIsArabic !== currentIsArabic) {
      parts.push(current);
      current = "";
    }
    current += char;
    currentIsArabic = charIsArabic;
  });

  if (current) {
    parts.push(current);
  }

  return parts;
}

function isArabicText(value: string) {
  return ARABIC_RE.test(value);
}
