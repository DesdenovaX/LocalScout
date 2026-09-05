import { ReactNode } from "react";
import { I18nManager, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Bell, Camera, Image, LocateFixed, MapPinned } from "lucide-react-native";
import { Button } from "../components/ui/Button";
import { useTheme } from "../theme";

type PermissionSetupScreenProps = {
  loading?: boolean;
  onContinue: () => void;
};

function textAlignFor(direction: "ltr" | "rtl") {
  if (I18nManager.isRTL) {
    return direction === "rtl" ? "left" : "right";
  }
  return direction === "rtl" ? "right" : "left";
}

export function PermissionSetupScreen({ loading, onContinue }: PermissionSetupScreenProps) {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const direction = i18n.language === "ar" ? "rtl" : "ltr";
  const textAlign = textAlignFor(direction);

  const permissionItems = [
    {
      icon: <Camera size={22} color={colors.primary} />,
      title: t("permissions.cameraTitle"),
      body: t("permissions.cameraBody"),
    },
    {
      icon: <LocateFixed size={22} color={colors.primary} />,
      title: t("permissions.locationTitle"),
      body: t("permissions.locationBody"),
    },
    {
      icon: <MapPinned size={22} color={colors.primary} />,
      title: t("permissions.backgroundLocationTitle"),
      body: t("permissions.backgroundLocationBody"),
    },
    {
      icon: <Bell size={22} color={colors.primary} />,
      title: t("permissions.notificationsTitle"),
      body: t("permissions.notificationsBody"),
    },
    {
      icon: <Image size={22} color={colors.primary} />,
      title: t("permissions.photoLibraryTitle"),
      body: t("permissions.photoLibraryBody"),
    },
  ];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={[styles.content, { padding: spacing.md, gap: spacing.md }]}>
        <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.xl, textAlign, writingDirection: direction }}>
          {t("permissions.setupTitle")}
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
          {t("permissions.setupBody")}
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surfaceGlass, borderColor: colors.glassBorder, borderRadius: radius.lg, shadowColor: colors.shadow },
            elevation.glass,
          ]}
        >
          {permissionItems.map((item, index) => (
            <PermissionReason
              key={item.title}
              body={item.body}
              icon={item.icon}
              last={index === permissionItems.length - 1}
              title={item.title}
            />
          ))}
        </View>
        <Button title={t("permissions.setupContinue")} onPress={onContinue} loading={loading} disabled={loading} />
      </ScrollView>
    </SafeAreaView>
  );
}

function PermissionReason({ body, icon, last, title }: { body: string; icon: ReactNode; last: boolean; title: string }) {
  const { colors, typography, spacing, radius } = useTheme();
  const { i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const direction = i18n.language === "ar" ? "rtl" : "ltr";
  const textAlign = textAlignFor(direction);

  return (
    <View
      style={[
        styles.reason,
        {
          borderBottomColor: colors.separator,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
          gap: spacing.sm,
          padding: spacing.md,
        },
      ]}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.primaryGlass, borderColor: colors.borderStrong, borderRadius: radius.md }]}>
        {icon}
      </View>
      <View style={styles.reasonText}>
        <Text
          style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md, textAlign, writingDirection: direction }}
        >
          {title}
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
          {body}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
  },
  card: {
    borderWidth: 1,
    position: "relative",
  },

  reason: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  iconWrap: {
    width: 42,
    height: 42,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  reasonText: {
    flex: 1,
  },
});
