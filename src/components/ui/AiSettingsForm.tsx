import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { Check, ChevronDown, Eye, EyeOff, KeyRound, ScanLine } from "lucide-react-native";
import * as Clipboard from "expo-clipboard";
import { Button, getButtonPalette } from "./Button";
import { InputField } from "./InputField";
import { useTheme } from "../../theme";
import { openExternalHttpsUrl } from "../../services/linking";
import { AI_PROVIDER_KEY_URLS, AiProvider, getAiApiKey, SUPPORTED_AI_PROVIDERS } from "../../services/aiSettings";
import { confirmDelete } from "../../services/confirmDelete";

type AiSettingsFormProps = {
  apiKey: string;
  provider: AiProvider;
  onApiKeyChange: (value: string) => void;
  onProviderChange: (provider: AiProvider) => Promise<void> | void;
  onCommit: (apiKey: string, provider: AiProvider) => Promise<void> | void;
};

type Status = "saved" | "pasted" | "clipboardEmpty" | undefined;

export function AiSettingsForm({ apiKey, provider, onApiKeyChange, onProviderChange, onCommit }: AiSettingsFormProps) {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, radius, mode, elevation3d } = useTheme();
  const [showKey, setShowKey] = useState(false);
  const [providerMenuOpen, setProviderMenuOpen] = useState(false);
  const [status, setStatus] = useState<Status>();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const direction = i18n.language === "ar" ? "rtl" : "ltr";
  const textAlign = direction === "rtl" ? "right" : "left";

  const commit = useCallback(
    async (nextKey: string, nextProvider: AiProvider, nextStatus: Exclude<Status, "clipboardEmpty"> = "saved") => {
      if (!nextKey.trim()) {
        const savedKey = await getAiApiKey(nextProvider);
        if (savedKey && !await confirmDelete(t, t("profile.apiKey"))) {
          onApiKeyChange(savedKey);
          return;
        }
      }
      await onCommit(nextKey.trim(), nextProvider);
      setStatus(nextStatus);
    },
    [onCommit, onApiKeyChange, t]
  );

  const handlePaste = useCallback(async () => {
    const cleaned = (await Clipboard.getStringAsync()).trim();
    if (!cleaned) {
      setStatus("clipboardEmpty");
      return;
    }
    onApiKeyChange(cleaned);
    await commit(cleaned, provider, "pasted");
  }, [commit, onApiKeyChange, provider]);

  const handleProviderChange = useCallback(
    async (nextProvider: AiProvider) => {
      setProviderMenuOpen(false);
      setStatus(undefined);
      if (nextProvider === provider) return;
      await onProviderChange(nextProvider);
    },
    [onProviderChange, provider]
  );

  const statusText = status ? t(`aiSetup.${status}`) : undefined;
  const statusColor = status === "clipboardEmpty" ? colors.warning : colors.success;
  const providerLabel = t(`aiProvider.${provider}`);
  const providerButtonPalette = getButtonPalette("ghost", mode);

  return (
    <View style={[styles.form, { gap: spacing.sm }]}>
      <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md, textAlign, writingDirection: direction }}>
        {t("aiProvider.title")}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: providerMenuOpen }}
        onPress={() => setProviderMenuOpen((open) => !open)}
        style={({ pressed }) => [
          styles.providerButton,
          elevation3d.resting,
          {
            borderColor: providerMenuOpen ? colors.primary : providerButtonPalette.border,
            borderRadius: radius.md,
            shadowColor: providerButtonPalette.glow,
            shadowOpacity: pressed ? 0.08 : elevation3d.resting.shadowOpacity,
            shadowRadius: pressed ? 7 : elevation3d.resting.shadowRadius,
            elevation: pressed ? elevation3d.pressed.elevation : elevation3d.resting.elevation,
            transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.97 : 1 }],
          },
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={providerButtonPalette.gradient}
          start={{ x: 0.18, y: 0 }}
          end={{ x: 0.82, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <Text
          style={{
            color: providerButtonPalette.text,
            fontFamily: font.medium,
            fontSize: typography.size.md,
            flex: 1,
            textAlign,
            writingDirection: direction,
          }}
        >
          {providerLabel}
        </Text>
        <ChevronDown size={20} color={providerButtonPalette.text} />
      </Pressable>
      {providerMenuOpen ? (
        <View
          style={[
            styles.providerMenu,
            { borderColor: colors.glassBorder, borderRadius: radius.md, backgroundColor: colors.surfaceGlassStrong },
          ]}
        >
          {/*
            CR-23: only implemented providers are selectable. Unsupported
            entries remain in AI_PROVIDERS for stored-key display, but they
            must not look ready.
          */}
          {SUPPORTED_AI_PROVIDERS.map((option) => (
            <Pressable
              key={option}
              onPress={() => void handleProviderChange(option)}
              style={[styles.providerOption, { borderBottomColor: colors.glassBorder }]}
            >
              <Text
                style={{
                  color: colors.text,
                  fontFamily: font.medium,
                  fontSize: typography.size.sm,
                  flex: 1,
                  textAlign,
                  writingDirection: direction,
                }}
              >
                {t(`aiProvider.${option}`)}
              </Text>
              {option === provider ? <Check size={18} color={colors.primary} /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}

      <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md, textAlign, writingDirection: direction }}>
        {t("profile.apiKey")}
      </Text>
      <InputField
        value={apiKey}
        onChangeText={(value) => {
          onApiKeyChange(value);
          setStatus(undefined);
        }}
        onBlur={() => void commit(apiKey, provider)}
        secureTextEntry={!showKey}
        placeholder={t("aiProvider.apiKeyPlaceholder", { provider: providerLabel })}
        autoCapitalize="none"
        autoCorrect={false}
        right={
          <Button
            title={showKey ? t("profile.hideKey") : t("profile.showKey")}
            onPress={() => setShowKey((current) => !current)}
            variant="ghost"
            compact
            style={styles.keyVisibilityButton}
            icon={showKey ? <EyeOff size={18} color={colors.primary} /> : <Eye size={18} color={colors.primary} />}
          />
        }
      />
      <View style={[styles.actionRow, { gap: spacing.sm }]}>
        <Button
          title={t("aiSetup.pasteKey")}
          onPress={() => void handlePaste()}
          variant="secondary"
          icon={<ScanLine size={18} color={colors.secondary} />}
          style={styles.actionButton}
        />
        <Button
          title={t("profile.getKey")}
          onPress={() => openExternalHttpsUrl(AI_PROVIDER_KEY_URLS[provider])}
          variant="secondary"
          icon={<KeyRound size={18} color={colors.secondary} />}
          style={styles.actionButton}
        />
      </View>
      {statusText ? (
        <Text style={{ color: statusColor, fontFamily: font.medium, fontSize: typography.size.sm, textAlign, writingDirection: direction }}>
          {statusText}
        </Text>
      ) : null}
      <Text
        style={{ color: colors.success, fontFamily: font.medium, fontSize: typography.size.sm, textAlign, writingDirection: direction }}
      >
        {t("profile.apiKeySecure")}
      </Text>
      <Text
        style={{
          color: colors.textMuted,
          fontFamily: font.regular,
          fontSize: typography.size.sm,
          lineHeight: typography.lineHeight.sm,
          textAlign,
          writingDirection: direction,
        }}
      >
        {t("profile.tutorial")}
      </Text>
      <View
        style={[
          styles.routingNote,
          {
            backgroundColor: provider === "google" ? colors.primaryGlass : colors.warningSoft,
            borderColor: provider === "google" ? colors.borderStrong : colors.warning,
            borderRadius: radius.md,
          },
        ]}
      >
        <Text
          style={{
            color: provider === "google" ? colors.text : colors.warning,
            fontFamily: font.medium,
            fontSize: typography.size.sm,
            lineHeight: typography.lineHeight.sm,
            textAlign,
            writingDirection: direction,
          }}
        >
          {t(provider === "google" ? "aiProvider.googleRouting" : "aiProvider.modelsPending")}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    width: "100%",
  },
  providerButton: {
    minHeight: 52,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    overflow: "hidden",
  },
  providerMenu: {
    borderWidth: 1,
    overflow: "hidden",
  },
  providerOption: {
    minHeight: 48,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  keyVisibilityButton: {
    flexShrink: 0,
    minWidth: 116,
  },
  actionButton: {
    flexGrow: 1,
    minWidth: 150,
  },
  routingNote: {
    borderWidth: 1,
    padding: 12,
  },
});
