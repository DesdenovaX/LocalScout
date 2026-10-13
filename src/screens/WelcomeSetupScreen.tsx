import { ReactNode } from "react";
import { I18nManager, Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Languages, Moon, Sun } from "lucide-react-native";
import { Button } from "../components/ui/Button";
import { AppLanguage, setAppLanguage } from "../i18n";
import { useTheme } from "../theme";

type WelcomeSetupScreenProps = {
  onContinue: () => void;
};

const logo = require("../../assets/brand/localscouticon.png");

function textAlignFor(direction: "ltr" | "rtl") {
  if (I18nManager.isRTL) {
    return direction === "rtl" ? "left" : "right";
  }
  return direction === "rtl" ? "right" : "left";
}

export function WelcomeSetupScreen({ onContinue }: WelcomeSetupScreenProps) {
  const { t, i18n } = useTranslation();
  const { colors, elevation, mode, preference, radius, setPreference, spacing, typography } = useTheme();
  const arFont = typography.fonts.ar;
  const enFont = typography.fonts.en;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={[styles.content, { padding: spacing.md, gap: spacing.md }]}>
        <View
          style={[
            styles.logoShell,
            {
              backgroundColor: colors.surfaceGlassStrong,
              borderColor: colors.glassBorder,
              borderRadius: radius.xl,
              shadowColor: colors.shadow,
            },
            elevation.raised,
          ]}
        >
          <Image source={logo} resizeMode="cover" style={styles.logo} />
        </View>
        <View
          style={[
            styles.splitCard,
            { backgroundColor: colors.surfaceGlass, borderColor: colors.glassBorder, borderRadius: radius.lg, shadowColor: colors.shadow },
            elevation.glass,
          ]}
        >
          <View
            style={[styles.briefPane, styles.arabicPane, { borderBottomColor: colors.separator, padding: spacing.md, gap: spacing.sm }]}
          >
            <Text
              style={[
                styles.arabicText,
                { color: colors.text, fontFamily: arFont.bold, fontSize: typography.size.lg, textAlign: textAlignFor("rtl") },
              ]}
            >
              {t("onboarding.titleAr")}
            </Text>
            <Text
              style={[
                styles.arabicText,
                {
                  color: colors.textMuted,
                  fontFamily: arFont.regular,
                  fontSize: typography.size.sm,
                  lineHeight: typography.lineHeight.sm,
                  textAlign: textAlignFor("rtl"),
                },
              ]}
            >
              {t("onboarding.bodyAr")}
            </Text>
          </View>
          <View style={[styles.briefPane, styles.englishPane, { padding: spacing.md, gap: spacing.sm }]}>
            <Text
              style={[
                styles.englishText,
                { color: colors.text, fontFamily: enFont.bold, fontSize: typography.size.lg, textAlign: textAlignFor("ltr") },
              ]}
            >
              {t("onboarding.titleEn")}
            </Text>
            <Text
              style={[
                styles.englishText,
                {
                  color: colors.textMuted,
                  fontFamily: enFont.regular,
                  fontSize: typography.size.sm,
                  lineHeight: typography.lineHeight.sm,
                  textAlign: textAlignFor("ltr"),
                },
              ]}
            >
              {t("onboarding.bodyEn")}
            </Text>
          </View>
        </View>
        <View style={[styles.controls, { gap: spacing.sm }]}>
          <View
            style={[styles.toggleGroup, { backgroundColor: colors.surfaceGlass, borderColor: colors.glassBorder, borderRadius: radius.lg }]}
          >
            {(["ar", "en"] as AppLanguage[]).map((language) => (
              <SetupToggle
                key={language}
                icon={<Languages size={18} color={i18n.language === language ? colors.textInverse : colors.primary} />}
                label={language === "ar" ? "العربية" : "English"}
                selected={i18n.language === language}
                onPress={() => setAppLanguage(language)}
              />
            ))}
          </View>
          <View
            style={[styles.toggleGroup, { backgroundColor: colors.surfaceGlass, borderColor: colors.glassBorder, borderRadius: radius.lg }]}
          >
            <SetupToggle
              icon={
                <Sun
                  size={18}
                  color={preference === "light" || (preference === "system" && mode === "light") ? colors.textInverse : colors.primary}
                />
              }
              label={t("profile.theme.light")}
              selected={preference === "light" || (preference === "system" && mode === "light")}
              onPress={() => setPreference("light")}
            />
            <SetupToggle
              icon={
                <Moon
                  size={18}
                  color={preference === "dark" || (preference === "system" && mode === "dark") ? colors.textInverse : colors.primary}
                />
              }
              label={t("profile.theme.dark")}
              selected={preference === "dark" || (preference === "system" && mode === "dark")}
              onPress={() => setPreference("dark")}
            />
          </View>
        </View>
        <Button style={styles.continueButton} title={t("onboarding.continue")} onPress={onContinue} />
      </ScrollView>
    </SafeAreaView>
  );
}

function SetupToggle({ icon, label, onPress, selected }: { icon: ReactNode; label: string; onPress: () => void; selected: boolean }) {
  return (
    <Button compact icon={icon} onPress={onPress} style={styles.toggle} title={label} variant={selected ? "primary" : "quiet"} />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingBottom: 28,
  },
  continueButton: {
    width: "100%",
  },
  logoShell: {
    width: 124,
    height: 124,
    borderWidth: 1,
    alignSelf: "center",
    position: "relative",
  },

  logo: {
    width: "100%",
    height: "100%",
    borderRadius: 26,
  },
  splitCard: {
    borderWidth: 1,
    overflow: "hidden",
  },
  briefPane: {
    minHeight: 132,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  arabicPane: {
    alignItems: "flex-end",
  },
  englishPane: {
    alignItems: "flex-start",
    borderBottomWidth: 0,
  },
  arabicText: {
    alignSelf: "stretch",
    writingDirection: "rtl",
  },
  englishText: {
    alignSelf: "stretch",
    writingDirection: "ltr",
  },
  controls: {
    flexDirection: "column",
  },
  toggleGroup: {
    minHeight: 52,
    borderWidth: 1,
    overflow: "hidden",
    flexDirection: "row",
  },
  toggle: {
    flex: 1,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
});
