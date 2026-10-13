import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Appearance, ColorSchemeName } from "react-native";
import { colors, ThemeMode } from "./colors";
import { typography } from "./typography";
import { elevation, elevation3d, radius, spacing } from "./spacing";
import { storage } from "../services/storage";
import { getTermTranslationVersion, subscribeTermTranslations } from "../services/termTranslations";

export type ThemePreference = "system" | ThemeMode;

type ThemeContextValue = {
  mode: ThemeMode;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  colors: typeof colors.light;
  typography: typeof typography;
  spacing: typeof spacing;
  radius: typeof radius;
  elevation: typeof elevation;
  elevation3d: typeof elevation3d;
};

const THEME_KEY = "theme_preference";
const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const resolveMode = (preference: ThemePreference, scheme: ColorSchemeName): ThemeMode => {
  if (preference === "light" || preference === "dark") {
    return preference;
  }
  return scheme === "dark" ? "dark" : "light";
};

export function ThemeProvider({ children }: PropsWithChildren) {
  const termTranslationVersion = useSyncExternalStore(subscribeTermTranslations, getTermTranslationVersion, getTermTranslationVersion);
  const [scheme, setScheme] = useState<ColorSchemeName>(Appearance.getColorScheme() ?? "light");
  const [preferenceState, setPreferenceState] = useState<ThemePreference>(
    (storage.getString(THEME_KEY) as ThemePreference | undefined) ?? "system"
  );

  useEffect(() => {
    const subscription = Appearance.addChangeListener(({ colorScheme }) => setScheme(colorScheme ?? "light"));
    return () => subscription.remove();
  }, []);

  const setPreference = (preference: ThemePreference) => {
    storage.set(THEME_KEY, preference);
    setPreferenceState(preference);
  };

  const mode = resolveMode(preferenceState, scheme);
  const value = useMemo(() => {
    // Include termTranslationVersion so every useTheme consumer refreshes translated labels.
    void termTranslationVersion;
    return {
      mode,
      preference: preferenceState,
      setPreference,
      colors: colors[mode],
      typography,
      spacing,
      radius,
      elevation,
      elevation3d,
    };
  }, [mode, preferenceState, termTranslationVersion]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const theme = useContext(ThemeContext);
  if (!theme) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return theme;
}
