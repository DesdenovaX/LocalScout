import { useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";
import { useTheme } from "../../theme";
import type { PlaceLocation } from "../../types/place";
import { Button } from "./Button";
import { InputField } from "./InputField";

export type PhotoNameChoice = "old" | "photo" | "manual";
type Props = {
  uri: string;
  oldName: string;
  photoName: string;
  address?: string;
  oldLocation?: PlaceLocation;
  captureLocation?: PlaceLocation;
  usePhotoLocation: boolean;
  onLocationChange: (usePhoto: boolean) => void;
  manualName: string;
  onManualNameChange: (name: string) => void;
  onConfirm: (choice: PhotoNameChoice) => void;
  onCancel: () => void;
};

function pointLabel(location?: PlaceLocation) {
  return location ? `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}` : "";
}

function ReviewChoice({ label, detail, selected, disabled, coordinates, onPress }: {
  label: string; detail?: string; selected: boolean; disabled?: boolean; coordinates?: boolean; onPress: () => void;
}) {
  const { colors, typography, spacing, radius } = useTheme();
  const { i18n } = useTranslation();
  const rtl = i18n.language === "ar";
  const font = rtl ? typography.fonts.ar : typography.fonts.en;
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={[label, detail].filter(Boolean).join(": ")}
      accessibilityState={{ checked: selected, disabled: Boolean(disabled) }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.choice, { flexDirection: rtl ? "row-reverse" : "row", gap: spacing.sm,
        padding: spacing.sm, borderRadius: radius.md, borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.backgroundAlt, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      <View style={[styles.radio, { borderColor: selected ? colors.primary : colors.textMuted,
        backgroundColor: selected ? colors.primary : "transparent" }]}>
        {selected ? <Check size={14} color={colors.textInverse} /> : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm,
          textAlign: rtl ? "right" : "left" }}>{label}</Text>
        {detail ? <Text style={{ color: colors.textMuted, fontFamily: coordinates ? typography.fonts.en.regular : font.regular,
          fontSize: typography.size.xs, textAlign: rtl ? "right" : "left", writingDirection: coordinates ? "ltr" : "auto" }}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

export function PhotoIdentityReview(props: Props) {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, radius } = useTheme();
  const [choice, setChoice] = useState<PhotoNameChoice>();
  const manualInitialized = useRef(false);
  const rtl = i18n.language === "ar";
  const font = rtl ? typography.fonts.ar : typography.fonts.en;
  const textStyle = { color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs,
    textAlign: rtl ? "right" as const : "left" as const };
  const headingStyle = { ...textStyle, color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm };
  const canConfirm = choice === "manual" ? Boolean(props.manualName.trim())
    : choice === "old" ? Boolean(props.oldName.trim()) : choice === "photo" && Boolean(props.photoName.trim());
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.container}>
      <View accessibilityViewIsModal style={[styles.panel, { backgroundColor: colors.backgroundAlt,
        borderRadius: radius.lg, borderColor: colors.border, padding: spacing.md, gap: spacing.sm }]}>
        <Text accessibilityRole="header" style={{ ...headingStyle, fontFamily: font.bold, fontSize: typography.size.lg }}>{t("add.photoIdentityTitle")}</Text>
        <ScrollView style={styles.body} contentContainerStyle={{ gap: spacing.sm }} keyboardShouldPersistTaps="handled" bounces={false}>
          <Image source={{ uri: props.uri }} style={{ width: "100%", height: 100, borderRadius: radius.md }} resizeMode="contain" />
          <Text style={textStyle}>{t("add.photoIdentityHint")}</Text>
          <Text accessibilityRole="header" style={headingStyle}>{t("add.photoIdentityNameSection")}</Text>
          <ReviewChoice label={t("add.photoIdentityKeepName")} detail={props.oldName || "—"} selected={choice === "old"}
            disabled={!props.oldName.trim()} onPress={() => setChoice("old")} />
          <ReviewChoice label={t("add.photoIdentityUseName")} detail={props.photoName || "—"} selected={choice === "photo"}
            disabled={!props.photoName.trim()} onPress={() => setChoice("photo")} />
          <ReviewChoice label={t("add.photoIdentityManual")} selected={choice === "manual"} onPress={() => {
            if (!manualInitialized.current) {
              props.onManualNameChange(props.oldName);
              manualInitialized.current = true;
            }
            setChoice("manual");
          }} />
          {choice === "manual" ? <InputField accessibilityLabel={t("add.photoIdentityManual")}
            placeholder={t("add.photoIdentityManual")} value={props.manualName} onChangeText={props.onManualNameChange} maxLength={90} /> : null}
          <View style={{ height: 1, backgroundColor: colors.separator, marginVertical: spacing.xs }} />
          <Text accessibilityRole="header" style={headingStyle}>{t("add.photoIdentityLocationSection")}</Text>
          {props.address ? <Text style={textStyle}>{props.address}</Text> : null}
          <ReviewChoice label={t("add.photoIdentityKeepLocation")} detail={pointLabel(props.oldLocation)} coordinates
            selected={!props.usePhotoLocation} onPress={() => props.onLocationChange(false)} />
          {props.captureLocation ? <ReviewChoice label={t("add.photoIdentityUseLocation")} detail={pointLabel(props.captureLocation)} coordinates
            selected={props.usePhotoLocation} onPress={() => props.onLocationChange(true)} /> : null}
          <Text style={{ ...textStyle, color: props.captureLocation ? colors.textMuted : colors.warning }}>
            {t(props.captureLocation ? "add.photoIdentityLocationBody" : "add.photoVerificationLiveRequired")}
          </Text>
        </ScrollView>
        <View style={{ flexDirection: rtl ? "row-reverse" : "row", gap: spacing.sm, paddingTop: spacing.sm,
          borderTopWidth: 1, borderTopColor: colors.separator }}>
          <Button compact wrapText title={t("common.cancel")} variant="quiet" onPress={props.onCancel} style={styles.action} />
          <Button compact wrapText title={t("common.done")} disabled={!canConfirm}
            onPress={() => { if (choice && canConfirm) props.onConfirm(choice); }} style={styles.action} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { width: "100%", maxWidth: 520, maxHeight: "90%", flexShrink: 1 },
  panel: { width: "100%", flexShrink: 1, borderWidth: 1 },
  body: { flexGrow: 0, flexShrink: 1 },
  choice: { minHeight: 48, alignItems: "center", borderWidth: 1 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  action: { flex: 1, minHeight: 48 },
});
