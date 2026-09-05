import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Sparkles } from "lucide-react-native";
import { AiSettingsForm } from "../components/ui/AiSettingsForm";
import { Button } from "../components/ui/Button";
import { useTheme } from "../theme";
import { AiProvider, getAiApiKey, getAiProvider, saveAiApiKey, saveAiProvider } from "../services/aiSettings";

type AiKeySetupScreenProps = {
  onContinue: () => void;
};

export function AiKeySetupScreen({ onContinue }: AiKeySetupScreenProps) {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const [apiKey, setApiKey] = useState("");
  const [provider, setProvider] = useState<AiProvider>(getAiProvider);
  const [saving, setSaving] = useState(false);
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const direction = i18n.language === "ar" ? "rtl" : "ltr";
  const textAlign = direction === "rtl" ? "right" : "left";

  const commitSettings = useCallback(async (nextKey: string, nextProvider: AiProvider) => {
    saveAiProvider(nextProvider);
    await saveAiApiKey(nextKey, nextProvider);
  }, []);

  const changeProvider = useCallback(
    async (nextProvider: AiProvider) => {
      await saveAiApiKey(apiKey, provider);
      saveAiProvider(nextProvider);
      setProvider(nextProvider);
      setApiKey((await getAiApiKey(nextProvider)) ?? "");
    },
    [apiKey, provider]
  );

  const handleContinue = useCallback(async () => {
    setSaving(true);
    try {
      await commitSettings(apiKey, provider);
      onContinue();
    } finally {
      setSaving(false);
    }
  }, [apiKey, commitSettings, onContinue, provider]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={[styles.content, { padding: spacing.md, gap: spacing.md }]} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: "center", gap: spacing.sm }}>
          <View
            style={[styles.iconBadge, { backgroundColor: colors.primaryGlass, borderColor: colors.borderStrong, borderRadius: radius.xl }]}
          >
            <Sparkles size={30} color={colors.primary} />
          </View>
        </View>
        <Text
          style={{
            color: colors.text,
            fontFamily: font.bold,
            fontSize: typography.size.xl,
            textAlign,
            writingDirection: direction,
          }}
        >
          {t("aiSetup.title")}
        </Text>
        <Text
          style={{
            color: colors.textMuted,
            fontFamily: font.regular,
            fontSize: typography.size.md,
            lineHeight: typography.lineHeight.md,
            textAlign,
            writingDirection: direction,
          }}
        >
          {t("aiSetup.body")}
        </Text>

        <View
          style={[
            styles.card,
            { backgroundColor: colors.surfaceGlass, borderColor: colors.glassBorder, borderRadius: radius.lg, shadowColor: colors.shadow },
            elevation.glass,
          ]}
        >
          <AiSettingsForm
            apiKey={apiKey}
            provider={provider}
            onApiKeyChange={setApiKey}
            onProviderChange={changeProvider}
            onCommit={commitSettings}
          />
        </View>

        <Button title={t("aiSetup.continue")} onPress={() => void handleContinue()} loading={saving} disabled={saving} />
        <Button title={t("aiSetup.skip")} onPress={onContinue} variant="ghost" disabled={saving} />
      </ScrollView>
    </SafeAreaView>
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
  iconBadge: {
    width: 68,
    height: 68,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    borderWidth: 1,
    padding: 16,
  },
});
