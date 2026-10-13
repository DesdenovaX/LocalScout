import { memo, useCallback, useMemo, useState } from "react";
import { Alert, BackHandler, FlatList, Image as NativeImage, Keyboard, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useFocusEffect } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { BookOpen, ChevronLeft, ChevronRight, ExternalLink, Search, X } from "lucide-react-native";
import { useTheme } from "../theme";
import { BOTTOM_DOCK_BOTTOM_GAP, BOTTOM_TAB_HEIGHT } from "../navigation/bottomDock";
import { getGuideHighlight, getGuideShot, guideGroups, guideLinkKind, howToGuides, searchHowToGuides,
  type GuideStep, type HowToGuide } from "../content/howTo";
import { IconButton } from "./ui/IconButton";
import { InputField } from "./ui/InputField";
import { ZoomablePhotoModal } from "./ui/ZoomablePhotoModal";

type Props = { onClose: () => void; initialGuideId?: string };

export function HowToGuides({ onClose, initialGuideId }: Props) {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, radius } = useTheme();
  const rtl = i18n.language === "ar";
  const language = rtl ? "ar" : "en";
  const font = typography.fonts[language];
  const [history, setHistory] = useState<string[]>(() => howToGuides.some(guide => guide.id === initialGuideId) ? [initialGuideId!] : []);
  const [query, setQuery] = useState("");
  const [photoUri, setPhotoUri] = useState<string>();
  const selected = howToGuides.find(guide => guide.id === history[history.length - 1]);
  const visibleGuides = useMemo(() => searchHowToGuides(query), [query]);
  const goBack = useCallback(() => {
    if (history.length) setHistory(current => current.slice(0, -1));
    else if (query.trim()) setQuery("");
    else onClose();
    return true;
  }, [history.length, onClose, query]);
  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", goBack);
    return () => subscription.remove();
  }, [goBack]));
  const openGuide = useCallback((id: string) => {
    if (!howToGuides.some(guide => guide.id === id)) return;
    Keyboard.dismiss();
    setHistory(current => [...current, id]);
  }, []);
  const openLink = useCallback((url: string) => {
    const kind = guideLinkKind(url);
    if (kind === "guide") openGuide(url.slice(1));
    else if (kind === "external") void Linking.openURL(url).catch(() => Alert.alert(t("howTo.title"), t("howTo.linkFailed")));
  }, [openGuide, t]);
  const textStyle = { color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm,
    lineHeight: typography.lineHeight.md, textAlign: rtl ? "right" as const : "left" as const };
  const bottomSpace = BOTTOM_TAB_HEIGHT + BOTTOM_DOCK_BOTTOM_GAP + spacing.lg;
  return (
    <View style={styles.screen}>
      <View style={{ flexDirection: rtl ? "row-reverse" : "row", alignItems: "center", gap: spacing.md,
        paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}>
        <IconButton accessibilityLabel={selected ? t("howTo.backToTopics") : t("common.back")}
          icon={rtl ? <ChevronRight size={24} /> : <ChevronLeft size={24} />} onPress={goBack} tone="quiet" size={44} />
        <Text accessibilityRole="header" style={{ ...textStyle, flex: 1, color: colors.text, fontFamily: font.bold,
          fontSize: typography.size.lg }}>{t("howTo.title")}</Text>
      </View>
      {selected ? (
        <FlatList key={selected.id} data={selected.steps} keyExtractor={(_step, index) => `${selected.id}:${index}`}
          style={styles.screen} initialNumToRender={2} maxToRenderPerBatch={3} windowSize={5}
          contentContainerStyle={{ padding: spacing.md, paddingBottom: bottomSpace, gap: spacing.md }}
          ListHeaderComponent={<View style={{ gap: spacing.sm }}>
            <Text style={{ ...textStyle, color: colors.primary, fontFamily: font.semiBold }}>{guideGroups[selected.group][language]}</Text>
            <Text accessibilityRole="header" style={{ ...textStyle, color: colors.text, fontFamily: font.bold,
              fontSize: typography.size.xl, lineHeight: typography.lineHeight.xl }}>{selected.title[language]}</Text>
            <Text style={textStyle}>{selected.intro[language]}</Text>
            <Text style={textStyle}>{t("howTo.stepCount", { count: selected.steps.length })}</Text>
          </View>}
          renderItem={({ item, index }) => <GuideStepCard step={item} number={index + 1} onImage={setPhotoUri} onLink={openLink} />}
          ListFooterComponent={<View style={{ gap: spacing.md }}>
            {selected.note[language] ? <View style={{ borderStartWidth: 3, borderStartColor: colors.primary,
              padding: spacing.md, backgroundColor: colors.primarySoft, borderRadius: radius.sm }}>
              <Text style={textStyle}>{selected.note[language]}</Text>
            </View> : null}
            <Text style={{ ...textStyle, fontSize: typography.size.xs }}>{t("howTo.photoCredit")}</Text>
            <View style={{ flexDirection: rtl ? "row-reverse" : "row", gap: spacing.md, flexWrap: "wrap" }}>
              <Pressable accessibilityRole="link" onPress={() => openLink("https://commons.wikimedia.org/wiki/File:Starbucks_Coffee_Festival_Supermall_storefront.jpg")}
                style={styles.creditLink}><Text style={{ ...textStyle, color: colors.primary }}>{t("howTo.photoSource")}</Text></Pressable>
              <Pressable accessibilityRole="link" onPress={() => openLink("https://creativecommons.org/licenses/by-sa/4.0/")}
                style={styles.creditLink}><Text style={{ ...textStyle, color: colors.primary }}>CC BY-SA 4.0</Text></Pressable>
            </View>
          </View>} />
      ) : (
        <>
          <View style={{ paddingHorizontal: spacing.md, gap: spacing.sm, paddingBottom: spacing.sm }}>
            <Text style={textStyle}>{t("howTo.subtitle")}</Text>
            <InputField accessibilityLabel={t("howTo.search")} placeholder={t("howTo.search")} value={query}
              onChangeText={setQuery} returnKeyType="search" autoCorrect={false}
              left={<Search size={20} color={colors.textMuted} />}
              right={query ? <Pressable accessibilityRole="button" accessibilityLabel={t("howTo.clearSearch")}
                onPress={() => setQuery("")} hitSlop={10}><X size={20} color={colors.textMuted} /></Pressable> : undefined} />
            <Text accessibilityLiveRegion="polite" style={textStyle}>{t("howTo.guideCount", { count: visibleGuides.length })}</Text>
          </View>
          <FlatList data={visibleGuides} keyExtractor={guide => guide.id} keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag" style={styles.screen} initialNumToRender={8} windowSize={5}
            contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: bottomSpace, gap: spacing.sm }}
            ListEmptyComponent={<Text style={[textStyle, { paddingVertical: spacing.lg }]}>{t("howTo.noResults")}</Text>}
            renderItem={({ item, index }) => <GuideTopic guide={item}
              showGroup={index === 0 || visibleGuides[index - 1].group !== item.group} onPress={() => openGuide(item.id)} />} />
        </>
      )}
      <ZoomablePhotoModal uri={photoUri} onClose={() => setPhotoUri(undefined)} />
    </View>
  );
}

const GuideTopic = memo(function GuideTopic({ guide, showGroup, onPress }: { guide: HowToGuide; showGroup: boolean; onPress: () => void }) {
  const { i18n, t } = useTranslation();
  const { colors, typography, spacing, radius } = useTheme();
  const rtl = i18n.language === "ar";
  const language = rtl ? "ar" : "en";
  const font = typography.fonts[language];
  return (
    <View style={{ gap: spacing.sm }}>
      {showGroup ? <Text accessibilityRole="header" style={{ color: colors.primary, fontFamily: font.semiBold,
        fontSize: typography.size.sm, paddingTop: spacing.md, textAlign: rtl ? "right" : "left" }}>{guideGroups[guide.group][language]}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={guide.title[language]} onPress={onPress}
        style={({ pressed }) => ({ flexDirection: rtl ? "row-reverse" : "row", alignItems: "center", gap: spacing.sm,
          padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md,
          backgroundColor: colors.backgroundAlt, opacity: pressed ? 0.7 : 1 })}>
        <BookOpen size={20} color={colors.primary} />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md,
            textAlign: rtl ? "right" : "left" }}>{guide.title[language]}</Text>
          <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs,
            textAlign: rtl ? "right" : "left" }}>{t("howTo.stepCount", { count: guide.steps.length })}</Text>
        </View>
        {rtl ? <ChevronLeft size={18} color={colors.textMuted} /> : <ChevronRight size={18} color={colors.textMuted} />}
      </Pressable>
    </View>
  );
});

const GuideStepCard = memo(function GuideStepCard({ step, number, onImage, onLink }: {
  step: GuideStep; number: number; onImage: (uri: string) => void; onLink: (url: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, radius, mode } = useTheme();
  const language = i18n.language === "ar" ? "ar" : "en";
  const rtl = language === "ar";
  const font = typography.fonts[language];
  const shot = getGuideShot(step.imageKey, language, mode);
  const [cardWidth, setCardWidth] = useState(300);
  const highlight = shot ? getGuideHighlight(shot, step.target) : undefined;
  const imageWidth = shot ? Math.min(cardWidth, 420 * shot.dimensions[0] / shot.dimensions[1]) : 0;
  const imageHeight = shot ? imageWidth * shot.dimensions[1] / shot.dimensions[0] : 0;
  const textStyle = { color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs,
    lineHeight: typography.lineHeight.sm, textAlign: rtl ? "right" as const : "left" as const };
  return (
    <View onLayout={event => setCardWidth(Math.max(1, event.nativeEvent.layout.width - spacing.md * 2))}
      style={{ padding: spacing.md, gap: spacing.sm, borderWidth: 1, borderColor: colors.border,
        borderRadius: radius.lg, backgroundColor: colors.backgroundAlt }}>
      <View style={{ flexDirection: rtl ? "row-reverse" : "row", gap: spacing.sm, alignItems: "flex-start" }}>
        <View style={{ minWidth: 30, minHeight: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySoft }}>
          <Text style={{ color: colors.primary, fontFamily: font.bold }}>{number}</Text>
        </View>
        <Text accessibilityRole="header" style={{ color: colors.text, flex: 1, fontFamily: font.semiBold,
          fontSize: typography.size.md, lineHeight: typography.lineHeight.md, textAlign: rtl ? "right" : "left" }}>{step.text[language]}</Text>
      </View>
      {step.link ? <Pressable accessibilityRole="link" accessibilityLabel={step.link.label[language]} onPress={() => onLink(step.link!.url)}
        style={{ flexDirection: rtl ? "row-reverse" : "row", gap: spacing.sm, alignItems: "center", paddingVertical: spacing.sm, minHeight: 44 }}>
        <ExternalLink size={16} color={colors.primary} />
        <Text style={{ ...textStyle, flex: 1, color: colors.primary, fontFamily: font.semiBold, fontSize: typography.size.sm }}>{step.link.label[language]}</Text>
      </Pressable> : null}
      {shot ? <>
        <Pressable accessibilityRole="button" accessibilityLabel={t("howTo.openScreenshot", { step: number })}
          onPress={() => onImage(NativeImage.resolveAssetSource(shot.source).uri)}
          style={{ width: imageWidth, height: imageHeight, alignSelf: "center", overflow: "hidden", borderRadius: radius.sm }}>
          <Image source={shot.source} contentFit="contain" accessible={false} style={StyleSheet.absoluteFill} recyclingKey={shot.name} />
          {highlight ? <View pointerEvents="none" style={{ position: "absolute", borderWidth: 2, borderColor: "#FFB12D", borderRadius: radius.xs,
            left: imageWidth * highlight.left, top: imageHeight * highlight.top, width: imageWidth * highlight.width, height: imageHeight * highlight.height }} /> : null}
        </Pressable>
        <Text style={textStyle}>{t("howTo.zoomHint")}</Text>
        {shot.language !== language ? <Text style={textStyle}>{t("howTo.referenceLanguage", { language: t(`howTo.language.${shot.language}`) })}</Text> : null}
        {shot.example && shot.example !== "ai-studio-dialog" ? <Text style={textStyle}>{t(`howTo.example.${shot.example}`)}</Text> : null}
      </> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1 },
  creditLink: { minHeight: 44, justifyContent: "center" },
});
