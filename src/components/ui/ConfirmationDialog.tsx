import { useEffect, useId, useSyncExternalStore } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Trash2 } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { confirmation } from "../../services/confirmDelete";
import { useTheme } from "../../theme";
import { Button } from "./Button";

// Mount a host inside native modals too, so their confirmations stay on top.
export function ConfirmationDialog({ active = true, root = false }: { active?: boolean; root?: boolean }) {
  const host = useId();
  const request = useSyncExternalStore(confirmation.subscribe, confirmation.getSnapshot);
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const { i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  useEffect(() => active ? confirmation.registerHost(host, root) : undefined, [active, host, root]);
  if (!active || request?.host !== host) return null;
  const rtl = i18n.language === "ar";
  const font = rtl ? typography.fonts.ar : typography.fonts.en;
  const cancel = () => confirmation.answer(request.id, false);
  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={cancel}>
      <View style={[styles.overlay, { backgroundColor: colors.overlayStrong, paddingHorizontal: spacing.lg,
        paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={cancel} accessible={false} />
        <View accessibilityViewIsModal style={[styles.panel, elevation.raised, { backgroundColor: colors.backgroundAlt,
          borderColor: colors.glassBorder, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md, shadowColor: colors.shadow }]}>
          <View style={{ flexDirection: rtl ? "row-reverse" : "row", alignItems: "center", gap: spacing.sm }}>
            <Trash2 size={22} color={colors.danger} />
            <Text accessibilityRole="header" style={{ flex: 1, color: colors.text, fontFamily: font.bold,
              fontSize: typography.size.lg, textAlign: rtl ? "right" : "left" }}>{request.title}</Text>
          </View>
          <ScrollView style={styles.message} bounces={false}>
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.md,
              lineHeight: typography.lineHeight.md, textAlign: rtl ? "right" : "left" }}>{request.message}</Text>
          </ScrollView>
          <View style={{ flexDirection: rtl ? "row-reverse" : "row", gap: spacing.sm }}>
            <Button title={request.cancelLabel} onPress={cancel} variant="quiet" style={styles.action} />
            <Button title={request.confirmLabel} onPress={() => confirmation.answer(request.id, true)} variant="danger" style={styles.action} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: "center", justifyContent: "center" },
  panel: { width: "100%", maxWidth: 380, maxHeight: "90%", borderWidth: 1 },
  message: { flexGrow: 0, flexShrink: 1 },
  action: { flex: 1 },
});
