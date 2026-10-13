import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { confirmDelete } from "../services/confirmDelete";
import { ConfirmationDialog } from "../components/ui/ConfirmationDialog";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { LinearGradient } from "expo-linear-gradient";
import {
  BellOff,
  BellRing,
  ChevronDown,
  Compass,
  MapPin,
  Mic,
  Pencil,
  Plus,
  SquareCheckBig,
  Store,
  Trash2,
  X,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { BottomSheet } from "../components/ui/BottomSheet";
import { InputField } from "../components/ui/InputField";
import { KeywordChip } from "../components/ui/KeywordChip";
import { MixedLanguageText } from "../components/ui/MixedLanguageText";
import { getCategoryBilingualParts, getCategoryDisplayLabel } from "../services/categoryLabels";
import { getBestShoppingCategory, getShoppingCategorySuggestions } from "../services/shoppingIntent";
import { getShoppingItemBilingualParts, translateShoppingItemAndCache } from "../services/shoppingItemTranslations";
import { cleanShoppingQuantity, formatDictationPreview, localizeShoppingQuantity, splitShoppingQuantity } from "../services/shoppingText";
import { normalizeVoiceShoppingDraft } from "../services/shoppingItemPipeline";
import { hasGemmaApiKey, ExtractedShoppingItem } from "../services/voiceExtraction";
import {
  cancelScheduledNotificationsForItem,
  requestNotificationPermissionExplicit,
  scheduleDueDateNotification,
} from "../services/notifications";
import { requestBackgroundLocation, requestForegroundLocation } from "../services/location";
import { hasSeenExplorerModeIntro, markExplorerModeIntroSeen, setExplorerModeEnabled } from "../services/explorerMode";
import { useVoiceInput } from "../hooks/useVoiceInput";
import { useExplorerModeEnabled } from "../hooks/useExplorerMode";
import { DEFAULT_SHOPPING_LIST_ID, useShoppingListStore } from "../store/shoppingListStore";
import { useCenterActionStore } from "../store/centerActionStore";
import { usePlacesStore } from "../store/placesStore";
import { ShoppingItem, ShoppingItemDraft, ShoppingList, ShoppingPriority } from "../types/shoppingItem";
import { useTheme } from "../theme";

type ListModalMode = "create" | "rename";

export function ShoppingListScreen() {
  const { t, i18n } = useTranslation();
  const { colors, mode, typography, spacing, radius, elevation } = useTheme();
  const tabBarHeight = useBottomTabBarHeight();
  const navigation = useNavigation<any>();
  const isArabic = i18n.language === "ar";
  const font = isArabic ? typography.fonts.ar : typography.fonts.en;
  const lists = useShoppingListStore((state) => state.lists);
  const allItems = useShoppingListStore((state) => state.items);
  const activeListId = useShoppingListStore((state) => state.activeListId);
  const addItem = useShoppingListStore((state) => state.addItem);
  const addItems = useShoppingListStore((state) => state.addItems);
  const updateItem = useShoppingListStore((state) => state.updateItem);
  const toggleItemNotifications = useShoppingListStore((state) => state.toggleItemNotifications);
  const completeItem = useShoppingListStore((state) => state.completeItem);
  const removeItem = useShoppingListStore((state) => state.removeItem);
  const selectList = useShoppingListStore((state) => state.selectList);
  const addList = useShoppingListStore((state) => state.addList);
  const renameList = useShoppingListStore((state) => state.renameList);
  const removeList = useShoppingListStore((state) => state.removeList);
  const toggleListNotifications = useShoppingListStore((state) => state.toggleListNotifications);
  const refreshLinks = useShoppingListStore((state) => state.refreshLinks);
  const setCenterAction = useCenterActionStore((state) => state.setCenterAction);
  const clearCenterAction = useCenterActionStore((state) => state.clearCenterAction);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ShoppingItem | undefined>();
  const [listModalMode, setListModalMode] = useState<ListModalMode | undefined>();
  const [listNameDraft, setListNameDraft] = useState("");
  const [listStatus, setListStatus] = useState("");
  const [serviceName, setServiceName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [linkedKeyword, setLinkedKeyword] = useState<string | undefined>();
  const [priority, setPriority] = useState<ShoppingPriority>("normal");
  const [dueDate, setDueDate] = useState<Date | undefined>();
  const [showDate, setShowDate] = useState(false);
  const [apiEnabled, setApiEnabled] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("");
  const [voiceProcessing, setVoiceProcessing] = useState(false);
  const [listPickerOpen, setListPickerOpen] = useState(false);
  const [listEditTargetId, setListEditTargetId] = useState<string | undefined>();
  const [linksReady, setLinksReady] = useState(false);
  const [linksRefreshing, setLinksRefreshing] = useState(false);
  const [linksRefreshFailed, setLinksRefreshFailed] = useState(false);
  const [, setItemTranslationRefresh] = useState(0);
  const explorerModeEnabled = useExplorerModeEnabled();
  const activeList = lists.find((list) => list.id === activeListId) ?? lists[0];
  const listCounts = useMemo(() => {
    const counts = new Map<string, number>();
    allItems.forEach((item) => {
      counts.set(item.listId, (counts.get(item.listId) ?? 0) + 1);
    });
    return counts;
  }, [allItems]);
  const activeItems = useMemo(() => allItems.filter((item) => item.listId === activeList?.id), [activeList?.id, allItems]);
  const hasAnyListItems = allItems.length > 0;
  const suggestions = getShoppingCategorySuggestions(serviceName);

  const listDisplayName = useCallback(
    (list: ShoppingList) => (list.id === DEFAULT_SHOPPING_LIST_ID && list.name === "Home" ? t("shopping.defaultListName") : list.name),
    [t]
  );

  const saveDraftsInFlight = useRef(false);
  const resetForm = useCallback(() => {
    saveDraftsInFlight.current = false;
    setServiceName("");
    setQuantity("");
    setLinkedKeyword(undefined);
    setPriority("normal");
    setDueDate(undefined);
    setShowDate(false);
    setEditingItem(undefined);
  }, []);

  const closeSheet = useCallback(() => {
    resetForm();
    setSheetOpen(false);
  }, [resetForm]);

  const openListModal = (mode: ListModalMode, targetList?: ShoppingList) => {
    setListModalMode(mode);
    setListStatus("");
    setListEditTargetId(mode === "rename" ? (targetList?.id ?? activeList?.id) : undefined);
    setListNameDraft(mode === "rename" ? (targetList?.name ?? activeList?.name ?? "") : "");
  };

  const closeListModal = () => {
    setListModalMode(undefined);
    setListNameDraft("");
    setListStatus("");
    setListEditTargetId(undefined);
  };

  const saveList = () => {
    const listToRename = listEditTargetId ? lists.find((list) => list.id === listEditTargetId) : activeList;
    const saved = listModalMode === "rename" && listToRename ? renameList(listToRename.id, listNameDraft) : Boolean(addList(listNameDraft));
    if (!saved) {
      setListStatus(t("shopping.listNameInvalid"));
      return;
    }
    closeListModal();
  };

  const translateShoppingItemName = useCallback(async (name: string) => {
    await translateShoppingItemAndCache(name);
    setItemTranslationRefresh((value) => value + 1);
  }, []);

  const saveDrafts = useCallback(
    async (drafts: ShoppingItemDraft[], isCurrent: () => boolean) => {
      if (saveDraftsInFlight.current || !isCurrent() || useShoppingListStore.getState().activeListId !== activeListId) return null;
      saveDraftsInFlight.current = true;
      try {
        const created = addItems(drafts);
        for (const item of created) {
          void translateShoppingItemName(item.serviceName).catch(() => undefined);
          if (activeList?.notificationsEnabled) void scheduleDueDateNotification(item).catch(() => undefined);
        }
        return created;
      } catch (error) {
        saveDraftsInFlight.current = false;
        throw error;
      }
    },
    [activeList?.notificationsEnabled, activeListId, addItems, translateShoppingItemName]
  );

  const handleVoiceResult = useCallback(
    async (voiceItems: ExtractedShoppingItem[], transcript: string, isCurrent: () => boolean) => {
      if (!isCurrent()) return;
      setVoiceProcessing(true);
      setVoiceStatus(t("shopping.voiceProcessing"));
      try {
        const cleanItems = voiceItems.map((item) => normalizeVoiceShoppingDraft(item)).filter((item) => item.serviceName);

        if (cleanItems.length === 0 && transcript.trim()) {
          cleanItems.push(normalizeVoiceShoppingDraft({ serviceName: transcript }));
        }
        if (cleanItems.length === 0) {
          return;
        }

        if (cleanItems.length === 1) {
          setServiceName(cleanItems[0].serviceName);
          setQuantity(cleanItems[0].quantity ?? "");
          setPriority(cleanItems[0].priority);
          setLinkedKeyword(getBestShoppingCategory(cleanItems[0].serviceName, cleanItems[0].linkedKeyword));
          setVoiceStatus(t("shopping.voiceReady"));
          setVoiceModalOpen(false);
          return;
        }

        const created = await saveDrafts(
          cleanItems.map((item) => ({
            serviceName: item.serviceName,
            quantity: item.quantity,
            linkedKeyword: getBestShoppingCategory(item.serviceName, item.linkedKeyword),
            priority: item.priority,
          })),
          isCurrent
        );
        if (!created || !isCurrent()) return;
        resetForm();
        saveDraftsInFlight.current = true;
        setVoiceModalOpen(false);
        setSheetOpen(false);
        setVoiceStatus(t("shopping.voiceAdded", { count: created.length }));
      } finally {
        setVoiceProcessing(false);
      }
    },
    [resetForm, saveDrafts, t]
  );

  const voice = useVoiceInput(handleVoiceResult, { silenceMs: 3_000, endGraceMs: 3_000 });
  const previewLines = useMemo(() => (voiceModalOpen ? formatDictationPreview(voice.transcript) : []), [voiceModalOpen, voice.transcript]);
  const voiceIsRecording = voice.isRecording;
  const voiceStart = voice.start;
  const voiceStop = voice.stop;
  const openVoiceModal = useCallback(() => {
    setVoiceStatus("");
    setVoiceProcessing(false);
    setVoiceModalOpen(true);
    if (!apiEnabled) {
      setVoiceStatus(t("shopping.voiceDisabled"));
      return;
    }
    void voiceStart("ar-EG");
  }, [apiEnabled, t, voiceStart]);
  const closeVoiceModal = useCallback(() => {
    voiceStop();
    setVoiceProcessing(false);
    setVoiceModalOpen(false);
  }, [voiceStop]);

  useEffect(() => {
    if (!sheetOpen && voiceModalOpen) {
      closeVoiceModal();
    }
  }, [closeVoiceModal, sheetOpen, voiceModalOpen]);

  const getPriorityColor = useCallback(
    (value: ShoppingPriority) => (value === "high" ? colors.danger : colors.success),
    [colors.danger, colors.success]
  );

  useEffect(() => {
    if (!sheetOpen || !voiceModalOpen || !voice.isRecording || !voice.transcript.trim()) {
      return;
    }
    const parsed = normalizeVoiceShoppingDraft({ serviceName: voice.transcript });
    if (!parsed.serviceName) {
      return;
    }
    setServiceName(parsed.serviceName);
    setPriority(parsed.priority);
    setLinkedKeyword(undefined);
    setVoiceStatus("");
    if (parsed.quantity) {
      setQuantity((current) => (current.trim() ? current : localizeShoppingQuantity(parsed.quantity, "en")));
    }
  }, [i18n.language, sheetOpen, voiceModalOpen, voice.isRecording, voice.transcript]);

  useFocusEffect(
    useCallback(() => {
      if (sheetOpen) {
        setCenterAction({
          icon: "mic",
          labelKey: "shopping.voiceAction",
          onPress: openVoiceModal,
        });
      } else {
        setCenterAction({
          icon: "plus",
          labelKey: "common.add",
          onPress: () => {
            resetForm();
            setSheetOpen(true);
          },
        });
      }
      return clearCenterAction;
    }, [clearCenterAction, openVoiceModal, resetForm, setCenterAction, sheetOpen])
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      hasGemmaApiKey().then((enabled) => {
        if (active) {
          setApiEnabled(enabled);
        }
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const reconcileLinks = useCallback(
    async (isActive: () => boolean = () => true) => {
      if (!isActive()) {
        return false;
      }
      setLinksReady(false);
      setLinksRefreshFailed(false);
      setLinksRefreshing(true);
      try {
        const refreshed = await refreshLinks();
        if (!isActive()) {
          return false;
        }
        if (refreshed) {
          setLinksReady(true);
          setLinksRefreshFailed(false);
        } else {
          setLinksRefreshFailed(true);
        }
        return refreshed;
      } catch {
        if (isActive()) {
          setLinksReady(false);
          setLinksRefreshFailed(true);
        }
        return false;
      } finally {
        if (isActive()) {
          setLinksRefreshing(false);
        }
      }
    },
    [refreshLinks]
  );

  const retryLinks = useCallback(() => {
    void reconcileLinks();
  }, [reconcileLinks]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void reconcileLinks(() => active);
      return () => {
        active = false;
      };
    }, [reconcileLinks])
  );

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        if (voiceModalOpen) {
          closeVoiceModal();
          return true;
        }
        if (voiceIsRecording) {
          voiceStop();
          return true;
        }
        if (listModalMode) {
          closeListModal();
          return true;
        }
        if (sheetOpen) {
          closeSheet();
          return true;
        }
        return false;
      });
      return () => subscription.remove();
    }, [closeSheet, closeVoiceModal, listModalMode, sheetOpen, voiceIsRecording, voiceModalOpen, voiceStop])
  );

  const save = async () => {
    if (saveDraftsInFlight.current) return;
    if (!serviceName.trim()) {
      return;
    }
    const parsed = splitShoppingQuantity(serviceName);
    const cleanName = parsed.name;
    if (!cleanName) {
      return;
    }
    const explicitQuantity = cleanShoppingQuantity(quantity);
    const cleanQuantity = explicitQuantity || parsed.quantity;
    const effectiveLinkedKeyword = getBestShoppingCategory(cleanName, linkedKeyword);
    if (useShoppingListStore.getState().activeListId !== activeListId) return;
    saveDraftsInFlight.current = true;
    try {
      if (editingItem) {
        const isLinked = usePlacesStore.getState().searchPlaces(effectiveLinkedKeyword || cleanName).length > 0;
        updateItem(editingItem.id, {
          serviceName: cleanName,
          quantity: cleanQuantity,
          linkedKeyword: effectiveLinkedKeyword,
          priority,
          dueDate: dueDate?.toISOString(),
          isLinked,
        });
        if (activeList?.notificationsEnabled) {
          void scheduleDueDateNotification({
            ...editingItem,
            serviceName: cleanName,
            quantity: cleanQuantity,
            linkedKeyword: effectiveLinkedKeyword,
            priority,
            dueDate: dueDate?.toISOString(),
            isLinked,
          }).catch(() => undefined);
        }
      } else {
        const item = addItem({
          serviceName: cleanName,
          quantity: cleanQuantity,
          linkedKeyword: effectiveLinkedKeyword,
          priority,
          dueDate: dueDate?.toISOString(),
        });
        if (activeList?.notificationsEnabled) {
          void scheduleDueDateNotification(item).catch(() => undefined);
        }
      }
      void translateShoppingItemName(cleanName).catch(() => undefined);
      resetForm();
      saveDraftsInFlight.current = true;
      setSheetOpen(false);
    } catch {
      saveDraftsInFlight.current = false;
      Alert.alert(t("appName"), t("add.saveFailed"));
    }
  };

  const handleToggleItemNotifications = async (item: ShoppingItem) => {
    const updated = toggleItemNotifications(item.id);
    if (!updated) {
      return;
    }
    if (!updated.notificationsEnabled) {
      await cancelScheduledNotificationsForItem(updated.id);
      return;
    }
    if (activeList?.notificationsEnabled) {
      await scheduleDueDateNotification(updated);
    }
  };

  const handleEditPress = (item: ShoppingItem) => {
    resetForm();
    setEditingItem(item);
    setServiceName(item.serviceName);
    setQuantity(localizeShoppingQuantity(item.quantity, i18n.language));
    setLinkedKeyword(item.linkedKeyword);
    setPriority(item.priority);
    setDueDate(item.dueDate ? new Date(item.dueDate) : undefined);
    setSheetOpen(true);
  };

  const openSavedPlacesForItem = (item: ShoppingItem) => {
    if (!linksReady || !item.isLinked) {
      return;
    }
    navigation.navigate("Tabs", {
      screen: "Directory",
      params: {
        categoryFilter: item.linkedKeyword || item.serviceName,
      },
    });
  };

  const enableExplorerMode = async () => {
    try {
      const notifications = await requestNotificationPermissionExplicit();
      if (!notifications.granted) {
        Alert.alert(t("permissions.notificationsTitle"), t("permissions.notificationsBody"));
        setExplorerModeEnabled(false);
        return;
      }
      const foreground = await requestForegroundLocation();
      if (!foreground.granted) {
        Alert.alert(t("permissions.locationTitle"), t("permissions.locationBody"));
        setExplorerModeEnabled(false);
        return;
      }
      const permission = await requestBackgroundLocation();
      if (!permission.granted) {
        Alert.alert(t("shopping.explorerPermissionTitle"), t("shopping.explorerPermissionBody"));
        setExplorerModeEnabled(false);
        return;
      }
      setExplorerModeEnabled(true);
    } finally {
    }
  };

  const toggleExplorerMode = (enabled: boolean) => {
    if (!enabled) {
      setExplorerModeEnabled(false);
      return;
    }
    if (!hasAnyListItems) {
      Alert.alert(t("shopping.explorerNeedsItemsTitle"), t("shopping.explorerNeedsItemsBody"), [{ text: t("common.done") }]);
      setExplorerModeEnabled(false);
      return;
    }
    if (hasSeenExplorerModeIntro()) {
      void enableExplorerMode();
      return;
    }
    Alert.alert(t("shopping.explorerTitle"), t("shopping.explorerIntro"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("shopping.explorerTurnOn"),
        onPress: () => {
          markExplorerModeIntroSeen();
          void enableExplorerMode();
        },
      },
    ]);
  };

  useEffect(() => {
    if (explorerModeEnabled && !hasAnyListItems) {
      setExplorerModeEnabled(false);
    }
  }, [explorerModeEnabled, hasAnyListItems]);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <LinearGradient
        pointerEvents="none"
        colors={mode === "dark" ? (["#070611", "#120A22", "#0A0714"] as const) : (["#F7F4FF", "#F0E8FC", "#FBFAFF"] as const)}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[
          styles.backgroundOrb,
          styles.backgroundOrbTop,
          { backgroundColor: mode === "dark" ? colors.primaryGlass : colors.accentSoft },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.backgroundOrb,
          styles.backgroundOrbBottom,
          { backgroundColor: mode === "dark" ? colors.categoryGlass : colors.primarySoft },
        ]}
      />
      <View style={[styles.header, { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: 10 }]}>
        <View style={styles.headerTop}>
          <View style={styles.headerTitleCopy}>
            <Text
              maxFontSizeMultiplier={1}
              numberOfLines={1}
              style={{
                color: colors.primary,
                fontFamily: font.semiBold,
                fontSize: typography.size.xs,
                textAlign: isArabic ? "right" : "left",
                writingDirection: isArabic ? "rtl" : "ltr",
              }}
            >
              {activeList ? t("shopping.itemCount", { count: activeItems.length }) : t("shopping.empty")}
            </Text>
            <Text
              maxFontSizeMultiplier={1}
              numberOfLines={1}
              style={{
                color: colors.text,
                fontFamily: font.bold,
                fontSize: typography.size.xl,
                letterSpacing: -0.45,
                textAlign: isArabic ? "right" : "left",
                writingDirection: isArabic ? "rtl" : "ltr",
              }}
            >
              {t("shopping.title")}
            </Text>
          </View>
          <View style={styles.headerExplorerControl}>
            <Compass size={16} color={explorerModeEnabled ? colors.primary : colors.textMuted} />
            <Text numberOfLines={1} style={{ color: colors.textMuted, fontFamily: font.medium, fontSize: typography.size.xs }}>
              {t("shopping.explorerTitle")}
            </Text>
            <Switch
              accessibilityRole="switch"
              accessibilityLabel={t("shopping.explorerTitle")}
              accessibilityState={{ checked: explorerModeEnabled }}
              value={explorerModeEnabled}
              onValueChange={toggleExplorerMode}
              thumbColor={explorerModeEnabled ? "#FFFFFF" : mode === "dark" ? colors.textMuted : "#FFFFFF"}
              trackColor={{ false: colors.borderStrong, true: colors.primary }}
            />
          </View>
        </View>

        <View style={[styles.headerActions, { gap: spacing.sm }]}>
          {activeList ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("shopping.selectList", { defaultValue: "Select list" })}
              onPress={() => setListPickerOpen(true)}
              style={({ pressed }) => [
                styles.currentListButton,
                {
                  backgroundColor: mode === "dark" ? colors.elevatedGlass : colors.surfaceGlassStrong,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  opacity: pressed ? 0.76 : 1,
                  shadowColor: colors.shadow,
                  ...elevation.soft,
                },
              ]}
            >
              <View style={[styles.listSelectorIcon, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}>
                <SquareCheckBig size={16} color={colors.primary} />
              </View>
              <View style={styles.currentListCopy}>
                <Text
                  maxFontSizeMultiplier={1}
                  numberOfLines={1}
                  style={{
                    color: colors.text,
                    fontFamily: font.semiBold,
                    fontSize: typography.size.sm,
                    textAlign: isArabic ? "right" : "left",
                    writingDirection: isArabic ? "rtl" : "ltr",
                  }}
                >
                  {listDisplayName(activeList)}
                </Text>
                <Text
                  maxFontSizeMultiplier={1}
                  numberOfLines={1}
                  style={{
                    color: colors.textMuted,
                    fontFamily: font.regular,
                    fontSize: typography.size.xs,
                    textAlign: isArabic ? "right" : "left",
                    writingDirection: isArabic ? "rtl" : "ltr",
                  }}
                >
                  {t(activeList.notificationsEnabled ? "shopping.notificationsOn" : "shopping.notificationsOff")}
                </Text>
              </View>
              <ChevronDown size={17} color={colors.primary} />
            </Pressable>
          ) : null}
          {activeList ? (
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: activeList.notificationsEnabled }}
              accessibilityLabel={activeList.notificationsEnabled ? t("shopping.turnNotificationsOff") : t("shopping.turnNotificationsOn")}
              hitSlop={8}
              onPress={() => toggleListNotifications(activeList.id)}
              style={({ pressed }) => [
                styles.headerIconButton,
                {
                  backgroundColor: activeList.notificationsEnabled ? colors.primarySoft : colors.surfaceGlassStrong,
                  borderColor: activeList.notificationsEnabled ? colors.primaryGlass : colors.border,
                  borderRadius: radius.md,
                  opacity: pressed ? 0.72 : 1,
                  shadowColor: colors.shadow,
                  ...elevation.soft,
                },
              ]}
            >
              {activeList.notificationsEnabled ? (
                <BellRing size={19} color={colors.success} />
              ) : (
                <BellOff size={19} color={colors.textMuted} />
              )}
            </Pressable>
          ) : null}
        </View>

        {listStatus ? (
          <Text style={{ color: colors.warning, fontFamily: font.medium, fontSize: typography.size.sm }}>{listStatus}</Text>
        ) : null}
        {linksRefreshFailed || linksRefreshing ? (
          <View
            style={[
              styles.statusNotice,
              {
                backgroundColor: colors.warningSoft,
                borderColor: colors.warning,
                borderRadius: radius.md,
              },
            ]}
          >
            <Text style={{ color: colors.warning, flex: 1, fontFamily: font.medium, fontSize: typography.size.sm }}>
              {t(linksRefreshing ? "shopping.linksRefreshing" : "shopping.linksRefreshFailed")}
            </Text>
            <Button title={t("shopping.retryLinks")} onPress={retryLinks} loading={linksRefreshing} variant="quiet" compact />
          </View>
        ) : null}
      </View>
      <FlatList
        data={activeItems}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        updateCellsBatchingPeriod={40}
        windowSize={9}
        removeClippedSubviews
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.list, { paddingHorizontal: spacing.md, paddingTop: 8, gap: 10 }]}
        ListHeaderComponent={
          <>
            {voiceStatus ? (
              <View
                style={[
                  styles.statusNotice,
                  {
                    backgroundColor: colors.successSoft,
                    borderColor: colors.success,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Text style={{ color: colors.success, fontFamily: font.medium, fontSize: typography.size.sm }}>{voiceStatus}</Text>
              </View>
            ) : null}
            {!activeList?.notificationsEnabled ? (
              <View
                style={[
                  styles.statusNotice,
                  {
                    backgroundColor: colors.warningSoft,
                    borderColor: colors.warning,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <BellOff size={16} color={colors.warning} />
                <Text style={{ color: colors.warning, fontFamily: font.medium, fontSize: typography.size.sm, flex: 1 }}>
                  {t("shopping.listNotificationsOff")}
                </Text>
              </View>
            ) : null}
            {activeItems.length === 0 ? (
              <View style={styles.emptyState}>
                <View
                  style={[
                    styles.emptyIconSurface,
                    {
                      borderRadius: radius.xl,
                      borderColor: colors.borderStrong,
                      shadowColor: colors.glow,
                      ...elevation.glass,
                    },
                  ]}
                >
                  <VioletFace mode={mode} />
                  <SquareCheckBig size={34} color="#FFFFFF" strokeWidth={2.1} />
                </View>
                <Text
                  maxFontSizeMultiplier={1}
                  style={{
                    color: colors.text,
                    fontFamily: font.bold,
                    fontSize: typography.size.lg,
                    textAlign: "center",
                    writingDirection: isArabic ? "rtl" : "ltr",
                  }}
                >
                  {t("shopping.empty")}
                </Text>
                {activeList ? (
                  <Text
                    maxFontSizeMultiplier={1}
                    style={{
                      color: colors.textMuted,
                      fontFamily: font.regular,
                      fontSize: typography.size.sm,
                      textAlign: "center",
                      writingDirection: isArabic ? "rtl" : "ltr",
                    }}
                  >
                    {t("shopping.addingTo", { list: listDisplayName(activeList) })}
                  </Text>
                ) : null}
                <Button
                  title={t("shopping.addItem")}
                  onPress={() => {
                    resetForm();
                    setSheetOpen(true);
                  }}
                  variant="primary"
                  compact
                />
              </View>
            ) : null}
          </>
        }
        renderItem={({ item }) => (
          <View
            style={[
              styles.item,
              {
                backgroundColor: mode === "dark" ? colors.surfaceGlassStrong : colors.elevated,
                borderColor: colors.border,
                borderRadius: radius.lg,
                padding: 14,
                gap: 11,
                shadowColor: colors.shadow,
                ...elevation.soft,
              },
            ]}
          >
            <View style={styles.itemTopRow}>
              <View style={styles.itemInfoColumn}>
                <ShoppingItemIdentity itemName={item.serviceName} linkedKeyword={item.linkedKeyword} showCategory={false} />
              </View>
              <Pressable
                accessibilityLabel={
                  item.notificationsEnabled ? t("shopping.turnItemNotificationsOff") : t("shopping.turnItemNotificationsOn")
                }
                accessibilityRole="switch"
                accessibilityState={{ checked: item.notificationsEnabled }}
                accessibilityHint={t("shopping.itemPriority", { priority: t(`shopping.priority.${item.priority}`) })}
                hitSlop={8}
                onPress={() => {
                  void handleToggleItemNotifications(item);
                }}
                style={({ pressed }) => [
                  styles.itemBellButton,
                  {
                    backgroundColor: item.notificationsEnabled
                      ? item.priority === "high" ? colors.dangerSoft : colors.successSoft
                      : colors.backgroundTint,
                    borderColor: getPriorityColor(item.priority),
                    borderRadius: radius.sm,
                    opacity: pressed ? 0.64 : 1,
                  },
                ]}
              >
                {!item.notificationsEnabled ? (
                  <BellOff size={18} color={getPriorityColor(item.priority)} />
                ) : (
                  <BellRing size={18} color={getPriorityColor(item.priority)} />
                )}
              </Pressable>
            </View>
            <View style={[styles.itemInlineMeta, { gap: 7 }]}>
              <View
                style={[
                  styles.quantityRow,
                  {
                    backgroundColor: colors.backgroundTint,
                    borderColor: colors.separator,
                    borderRadius: radius.md,
                    paddingHorizontal: 9,
                    paddingVertical: 4,
                    gap: 6,
                  },
                ]}
              >
                <Text
                  maxFontSizeMultiplier={1}
                  numberOfLines={1}
                  style={{ color: colors.textMuted, fontFamily: font.semiBold, fontSize: typography.size.xs }}
                >
                  {isArabic ? "كمية" : "Qty"}
                </Text>
                <Text
                  maxFontSizeMultiplier={1}
                  numberOfLines={1}
                  style={[
                    styles.quantityMiniInput,
                    {
                      color: cleanShoppingQuantity(item.quantity) ? colors.text : colors.textMuted,
                      fontFamily: font.semiBold,
                      fontSize: typography.size.sm,
                      textAlign: "left",
                      writingDirection: "ltr",
                    },
                  ]}
                >
                  {localizeShoppingQuantity(item.quantity, "en") || "-"}
                </Text>
              </View>
              {item.linkedKeyword ? <ShoppingCategoryIdentity linkedKeyword={item.linkedKeyword} /> : null}
              {item.dueDate ? <KeywordChip label={new Date(item.dueDate).toLocaleDateString()} /> : null}
            </View>
            <View style={[styles.itemDivider, { backgroundColor: colors.separator }]} />
            <View style={[styles.itemBottomActions, { gap: 7 }]}>
              <Button
                title={linksReady && item.isLinked ? t("shopping.showSavedPlaces") : t("shopping.unlinked")}
                onPress={() => openSavedPlacesForItem(item)}
                disabled={!linksReady || !item.isLinked}
                variant="secondary"
                icon={<MapPin size={18} color={colors.secondary} />}
                style={styles.itemBottomIconButton}
                compact
                iconOnly
              />
              <Button
                title={t("shopping.complete")}
                onPress={async () => { if (await confirmDelete(t, item.serviceName)) completeItem(item.id); }}
                variant="success"
                icon={<SquareCheckBig size={18} color={colors.success} />}
                style={styles.itemBottomIconButton}
                compact
                iconOnly
              />
              <Button
                title={t("common.edit")}
                onPress={() => handleEditPress(item)}
                variant="ghost"
                icon={<Pencil size={17} color={colors.primary} />}
                style={styles.itemBottomIconButton}
                compact
                iconOnly
              />
              <Button
                title={t("common.delete")}
                onPress={async () => { if (await confirmDelete(t, item.serviceName)) removeItem(item.id); }}
                variant="danger"
                icon={<Trash2 size={17} color={colors.danger} />}
                style={styles.itemBottomIconButton}
                compact
                iconOnly
              />
            </View>
          </View>
        )}
      />
      <BottomSheet index={sheetOpen ? 0 : -1} snapPoints={["56%"]} enableDynamicSizing={false} onClose={() => setSheetOpen(false)}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.sheet,
            {
              padding: spacing.md,
              paddingBottom: tabBarHeight + spacing.md,
              gap: spacing.md,
            },
          ]}
        >
          <Text
            maxFontSizeMultiplier={1}
            style={{ backgroundColor: "transparent", color: colors.text, fontFamily: font.bold, fontSize: typography.size.lg }}
          >
            {editingItem ? t("shopping.editItem") : t("shopping.addItem")}
          </Text>
          {activeList ? (
            <Text
              maxFontSizeMultiplier={1}
              style={{ backgroundColor: "transparent", color: colors.textMuted, fontFamily: font.medium, fontSize: typography.size.sm }}
            >
              {t("shopping.addingTo", { list: listDisplayName(activeList) })}
            </Text>
          ) : null}
          {!apiEnabled ? (
            <Text
              maxFontSizeMultiplier={1}
              style={{ backgroundColor: "transparent", color: colors.warning, fontFamily: font.medium, fontSize: typography.size.sm }}
            >
              {t("shopping.voiceDisabled")}
            </Text>
          ) : null}
          {voice.error ? (
            <Text style={{ color: colors.warning, fontFamily: font.medium, fontSize: typography.size.sm }}>{t("shopping.voiceError")}</Text>
          ) : null}
          <View style={styles.sheetFieldRow}>
            <InputField
              value={serviceName}
              onChangeText={(value) => {
                setServiceName(value);
                setLinkedKeyword(undefined);
                setVoiceStatus("");
              }}
              placeholder={t("shopping.servicePlaceholder")}
              outerStyle={styles.sheetServiceField}
              wrapperStyle={styles.sheetInput}
              style={styles.sheetInputText}
            />
            <InputField
              value={quantity}
              onChangeText={setQuantity}
              placeholder={t("shopping.quantityShortPlaceholder")}
              outerStyle={styles.sheetQuantityField}
              wrapperStyle={styles.sheetInput}
              style={styles.sheetInputText}
            />
          </View>
          <View style={[styles.chips, { gap: spacing.sm }]}>
            {suggestions.map((suggestion) => (
              <KeywordChip
                key={suggestion.value}
                label={getCategoryDisplayLabel(suggestion.value, i18n.language)}
                selected={linkedKeyword === suggestion.value}
                onPress={() => setLinkedKeyword(suggestion.value)}
              />
            ))}
          </View>
          <View style={styles.priorityDateRow}>
            <View style={styles.priorityGroup}>
              <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm }}>{t("shopping.priority")}</Text>
              <View style={styles.priorityOptions}>
                {(["normal", "high"] as const).map((value) => {
                  const palette =
                    value === "high"
                      ? { color: colors.danger, soft: colors.dangerSoft }
                      : { color: colors.success, soft: colors.successSoft };
                  const selected = priority === value;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityLabel={t(`shopping.priority.${value}`)}
                      accessibilityState={{ selected }}
                      onPress={() => setPriority(value)}
                      style={({ pressed }) => [
                        styles.priorityChip,
                        {
                          backgroundColor: selected ? palette.soft : colors.backgroundTint,
                          borderColor: palette.color,
                          borderWidth: selected ? 2 : 1,
                          opacity: pressed ? 0.75 : 1,
                          shadowColor: palette.color,
                          transform: [{ scale: pressed ? 0.94 : 1 }],
                        },
                      ]}
                    >
                      <BellRing size={16} color={palette.color} />
                      <Text style={{ color: palette.color, fontFamily: selected ? font.semiBold : font.regular, fontSize: typography.size.xs }}>
                        {t(`shopping.priority.${value}`)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <Button
              title={dueDate ? dueDate.toLocaleDateString() : t("shopping.dueDateOptional")}
              onPress={() => setShowDate(true)}
              variant="quiet"
              compact
              style={styles.dueDateCompactButton}
            />
          </View>
          {dueDate ? <Button title={t("shopping.clearDueDate")} onPress={async () => { if (await confirmDelete(t, t("shopping.clearDueDate"))) setDueDate(undefined); }} variant="ghost" compact /> : null}
          {dueDate && activeList?.notificationsEnabled ? (
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm }}>
              {t("permissions.notificationsBody")}
            </Text>
          ) : null}
          {showDate ? (
            <DateTimePicker
              value={dueDate ?? new Date()}
              mode="date"
              onValueChange={(_, selected) => {
                setShowDate(false);
                setDueDate(selected);
              }}
              onDismiss={() => setShowDate(false)}
            />
          ) : null}
          <View style={[styles.sheetActions, { gap: spacing.sm }]}>
            <Button title={t("common.save")} onPress={save} disabled={!serviceName.trim()} style={styles.sheetActionButton} />
            <Button title={t("common.cancel")} onPress={closeSheet} variant="ghost" style={styles.sheetActionButton} />
          </View>
        </ScrollView>
      </BottomSheet>
      <Modal visible={listPickerOpen} transparent animationType="fade" onRequestClose={() => setListPickerOpen(false)}>
        <Pressable style={[styles.modalOverlay, { backgroundColor: colors.overlay }]} onPress={() => setListPickerOpen(false)}>
          <Pressable
            style={[
              styles.listPickerCard,
              {
                backgroundColor: colors.backgroundAlt,
                borderColor: colors.glassBorder,
                borderRadius: radius.xl,
                padding: spacing.md,
                gap: spacing.sm,
                ...elevation.glass,
              },
            ]}
            onPress={(event) => event.stopPropagation()}
          >
            <View style={styles.listPickerHeader}>
              <Text maxFontSizeMultiplier={1} style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.md }}>
                {t("shopping.selectList", { defaultValue: "Select list" })}
              </Text>
              <IconButton
                accessibilityLabel={t("shopping.newList")}
                icon={<Plus size={20} />}
                onPress={() => {
                  setListPickerOpen(false);
                  openListModal("create");
                }}
                radius={radius.md}
                size={40}
              />
            </View>
            {lists.map((list) => {
              const selected = list.id === activeListId;
              return (
                <Pressable
                  key={list.id}
                  accessibilityRole="button"
                  onPress={() => {
                    selectList(list.id);
                    setListPickerOpen(false);
                  }}
                  style={({ pressed }) => [
                    styles.listPickerRow,
                    {
                      backgroundColor: selected ? colors.primaryGlass : colors.elevated,
                      borderColor: selected ? colors.primary : colors.border,
                      borderRadius: radius.lg,
                      opacity: pressed ? 0.78 : 1,
                    },
                  ]}
                >
                  <View style={styles.listPickerText}>
                    <Text
                      maxFontSizeMultiplier={1}
                      numberOfLines={1}
                      style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.sm }}
                    >
                      {listDisplayName(list)}
                    </Text>
                    <Text
                      maxFontSizeMultiplier={1}
                      numberOfLines={1}
                      style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}
                    >
                      {t("shopping.itemCount", { count: listCounts.get(list.id) ?? 0 })}
                    </Text>
                  </View>
                  <View style={styles.listPickerActions}>
                    <IconButton
                      accessibilityLabel={t("common.edit")}
                      icon={<Pencil size={17} />}
                      onPress={(event) => {
                        event.stopPropagation();
                        setListPickerOpen(false);
                        openListModal("rename", list);
                      }}
                      radius={radius.sm}
                      size={38}
                    />
                    <IconButton
                      accessibilityLabel={t("common.delete")}
                      disabled={lists.length <= 1}
                      icon={<Trash2 size={17} />}
                      onPress={async (event) => {
                        event.stopPropagation();
                        if (!await confirmDelete(t, list.name)) return;
                        const removed = removeList(list.id);
                        if (!removed) {
                          setListStatus(t("shopping.keepOneList"));
                        }
                      }}
                      radius={radius.sm}
                      size={38}
                      tone="danger"
                    />
                  </View>
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
        <ConfirmationDialog active={listPickerOpen} />
      </Modal>
      <Modal visible={listModalMode !== undefined} transparent animationType="fade" onRequestClose={closeListModal}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceGlassStrong,
                borderColor: colors.glassBorder,
                borderRadius: radius.xl,
                padding: spacing.md,
                gap: spacing.md,
                ...elevation.raised,
              },
            ]}
          >
            <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.lg }}>
              {listModalMode === "rename" ? t("shopping.renameList") : t("shopping.newList")}
            </Text>
            <InputField
              value={listNameDraft}
              onChangeText={(value) => {
                setListNameDraft(value);
                setListStatus("");
              }}
              placeholder={t("shopping.listNamePlaceholder")}
            />
            {listStatus ? (
              <Text style={{ color: colors.warning, fontFamily: font.medium, fontSize: typography.size.sm }}>{listStatus}</Text>
            ) : null}
            <View style={[styles.sheetActions, { gap: spacing.sm }]}>
              <Button title={t("common.save")} onPress={saveList} disabled={!listNameDraft.trim()} style={styles.sheetActionButton} />
              <Button title={t("common.cancel")} onPress={closeListModal} variant="ghost" style={styles.sheetActionButton} />
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={voiceModalOpen} transparent animationType="fade" onRequestClose={closeVoiceModal}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.voiceCard,
              {
                backgroundColor: colors.surfaceGlassStrong,
                borderColor: colors.glassBorder,
                borderRadius: radius.xl,
                padding: spacing.lg,
                gap: spacing.md,
                ...elevation.raised,
              },
            ]}
          >
            <View style={styles.voiceHeader}>
              <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.lg }}>{t("shopping.voiceTitle")}</Text>
              <IconButton accessibilityLabel={t("common.cancel")} icon={<X size={20} />} onPress={closeVoiceModal} size={40} />
            </View>
            <View
              style={[
                styles.voiceMic,
                {
                  backgroundColor: voice.isRecording || voice.isProcessing || voiceProcessing ? colors.primaryGlass : colors.tagGlass,
                  borderColor: voice.isRecording || voice.isProcessing || voiceProcessing ? colors.primary : colors.tagBorder,
                  ...elevation.soft,
                },
              ]}
            >
              {voiceProcessing || voice.isProcessing ? (
                <ActivityIndicator color={colors.primary} size="large" />
              ) : (
                <Mic size={54} color={voice.isRecording ? colors.primary : colors.tag} strokeWidth={2.2} />
              )}
            </View>
            <Text style={{ color: colors.textMuted, fontFamily: font.medium, fontSize: typography.size.sm, textAlign: "center" }}>
              {voiceProcessing || voice.isProcessing
                ? t("shopping.voiceProcessing")
                : voice.isRecording
                  ? t("shopping.voiceListening")
                  : voiceStatus || t("shopping.voiceReady")}
            </Text>
            <View
              style={[
                styles.dictationBox,
                {
                  backgroundColor: colors.elevatedGlass,
                  borderColor: colors.glassBorder,
                  borderRadius: radius.lg,
                  padding: spacing.md,
                  gap: 8,
                },
              ]}
            >
              {previewLines.length > 0 ? (
                previewLines.map((line, index) => (
                  <View key={`${line.name}-${index}`} style={styles.voiceItemLine}>
                    {line.quantity ? (
                      <Text
                        maxFontSizeMultiplier={1}
                        numberOfLines={1}
                        style={[
                          styles.voiceItemQuantity,
                          {
                            color: colors.primary,
                            backgroundColor: colors.primarySoft,
                            borderColor: colors.primaryGlass,
                          },
                        ]}
                      >
                        {line.quantity}
                      </Text>
                    ) : null}
                    <MixedLanguageText weight="semiBold" numberOfLines={1} style={[styles.voiceItemName, { color: colors.text, flex: 1 }]}>
                      {line.name}
                    </MixedLanguageText>
                  </View>
                ))
              ) : (
                <MixedLanguageText
                  weight="medium"
                  style={{
                    color: colors.textMuted,
                    fontSize: typography.size.md,
                    minHeight: 72,
                    textAlign: i18n.language === "ar" ? "right" : "left",
                    writingDirection: i18n.language === "ar" ? "rtl" : "ltr",
                  }}
                >
                  {t("shopping.voiceTranscriptPlaceholder")}
                </MixedLanguageText>
              )}
              {previewLines.length > 0 ? (
                <Text maxFontSizeMultiplier={1} style={{ color: colors.textMuted, fontFamily: font.medium, fontSize: typography.size.xs }}>
                  {t("shopping.voiceDictationHint")}
                </Text>
              ) : null}
            </View>
            {voice.error ? (
              <Text style={{ color: colors.warning, fontFamily: font.medium, fontSize: typography.size.sm, textAlign: "center" }}>
                {t("shopping.voiceError")}
              </Text>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function VioletFace({ mode }: { mode: "light" | "dark" }) {
  return (
    <LinearGradient
      pointerEvents="none"
      colors={mode === "dark" ? (["#D8B4FE", "#B56BFF", "#8B5CF6"] as const) : (["#A855F7", "#8B5CF6", "#7C3AED"] as const)}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={StyleSheet.absoluteFill}
    />
  );
}

function ShoppingItemIdentity({
  itemName,
  linkedKeyword,
  showCategory = true,
}: {
  itemName: string;
  linkedKeyword?: string;
  showCategory?: boolean;
}) {
  const { colors, typography, spacing } = useTheme();
  const { english, arabic } = getShoppingItemBilingualParts(itemName);
  const isArabicName = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/.test(itemName);
  const sameName = getComparableTextKey(english) === getComparableTextKey(arabic);
  const englishValue = english && !sameName ? english : isArabicName ? "" : english || itemName;
  const arabicValue = arabic && !sameName ? arabic : isArabicName ? arabic || itemName : "";
  const categoryParts = linkedKeyword ? getCategoryBilingualParts(linkedKeyword) : undefined;

  return (
    <View style={[styles.itemIdentityBlock, { gap: spacing.xs }]}>
      <View style={[styles.itemNameStack, { gap: spacing.sm }]}>
        <MixedLanguageText
          numberOfLines={1}
          weight="semiBold"
          style={{
            color: englishValue ? colors.text : colors.textMuted,
            fontSize: typography.size.md,
            fontFamily: typography.fonts.en.semiBold,
            lineHeight: 22,
            flex: 1,
            minWidth: 0,
          }}
        >
          {englishValue}
        </MixedLanguageText>
        <MixedLanguageText
          numberOfLines={1}
          weight="semiBold"
          style={{
            color: arabicValue ? colors.text : colors.textMuted,
            fontSize: typography.size.md,
            fontFamily: typography.fonts.ar.semiBold,
            lineHeight: 24,
            textAlign: "right",
            writingDirection: "rtl",
            flex: 1,
            minWidth: 0,
          }}
        >
          {arabicValue || (isArabicName ? itemName : "")}
        </MixedLanguageText>
      </View>
      {showCategory && categoryParts ? (
        <View style={[styles.bilingualBoxRow, { gap: spacing.xs }]}>
          <BilingualValueBox label="EN" value={categoryParts.english} language="en" category hideLabel />
          <BilingualValueBox label="AR" value={categoryParts.arabic} language="ar" category hideLabel />
        </View>
      ) : null}
    </View>
  );
}

function ShoppingCategoryIdentity({ linkedKeyword }: { linkedKeyword: string }) {
  const { colors, typography, radius, spacing } = useTheme();
  const categoryParts = getCategoryBilingualParts(linkedKeyword);
  return (
    <View
      style={[
        styles.combinedCategoryChip,
        {
          backgroundColor: colors.categoryGlass,
          borderColor: colors.categoryBorder,
          borderRadius: radius.pill,
          paddingLeft: spacing.xs,
          paddingRight: spacing.sm,
        },
      ]}
    >
      <View
        style={[
          styles.categoryChipIcon,
          {
            backgroundColor: colors.categorySoft,
            borderColor: colors.categoryBorder,
            borderRadius: radius.pill,
          },
        ]}
      >
        <Store size={13} color={colors.category} />
      </View>
      <Text
        numberOfLines={1}
        style={{
          color: colors.category,
          fontFamily: typography.fonts.en.semiBold,
          fontSize: typography.size.xs,
          flexShrink: 1,
          maxWidth: "50%",
          lineHeight: 16,
        }}
      >
        {categoryParts.english}
      </Text>
      <Text
        numberOfLines={1}
        style={{
          color: colors.category,
          fontFamily: typography.fonts.ar.semiBold,
          fontSize: typography.size.xs,
          flex: 1,
          lineHeight: 17,
          textAlign: "right",
          writingDirection: "rtl",
        }}
      >
        {categoryParts.arabic}
      </Text>
    </View>
  );
}

function BilingualValueBox({
  label,
  value,
  language,
  category,
  strong,
  muted,
  hideLabel,
}: {
  label: "EN" | "AR";
  value: string;
  language: "en" | "ar";
  category?: boolean;
  strong?: boolean;
  muted?: boolean;
  hideLabel?: boolean;
}) {
  const { colors, typography, radius, spacing } = useTheme();
  const isArabic = language === "ar";
  const font = isArabic ? typography.fonts.ar : typography.fonts.en;
  const textColor = muted ? colors.textMuted : category ? colors.category : colors.text;

  return (
    <View
      style={[
        styles.bilingualValueBox,
        {
          backgroundColor: category ? colors.categorySoft : colors.surfaceGlass,
          borderColor: category ? colors.categoryBorder : colors.separator,
          borderRadius: radius.md,
          paddingHorizontal: spacing.sm,
          paddingVertical: 4,
        },
      ]}
    >
      {!hideLabel ? (
        <Text
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          style={{
            backgroundColor: "transparent",
            color: category ? colors.category : colors.primary,
            fontFamily: typography.fonts.en.bold,
            fontSize: 9,
            letterSpacing: 0,
          }}
        >
          {label}
        </Text>
      ) : null}
      <MixedLanguageText
        numberOfLines={1}
        weight={strong ? "semiBold" : "medium"}
        style={{
          color: textColor,
          fontSize: strong ? typography.size.sm : category ? typography.size.xs : 11,
          flex: 1,
          writingDirection: isArabic ? "rtl" : "ltr",
          textAlign: isArabic ? "right" : "left",
          fontFamily: font.medium,
        }}
      >
        {value}
      </MixedLanguageText>
    </View>
  );
}

function getComparableTextKey(value: string) {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, "");
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    overflow: "hidden",
  },
  backgroundOrb: {
    position: "absolute",
    borderRadius: 999,
    opacity: 0.52,
  },
  backgroundOrbTop: {
    width: 260,
    height: 260,
    top: -118,
    right: -96,
  },
  backgroundOrbBottom: {
    width: 220,
    height: 220,
    bottom: 80,
    left: -130,
    opacity: 0.34,
  },
  header: {
    zIndex: 1,
  },
  headerTop: {
    minHeight: 52,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 14,
  },
  headerTitleCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  headerExplorerControl: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minWidth: 112,
    justifyContent: "flex-end",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  currentListButton: {
    flex: 1,
    minHeight: 50,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  currentListCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  listSelectorIcon: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  headerIconButton: {
    width: 50,
    height: 50,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  explorerCard: {
    minHeight: 50,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  explorerIcon: {
    width: 34,
    height: 34,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  explorerText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  listPickerCard: {
    width: "88%",
    maxWidth: 420,
    borderWidth: 1,
  },
  listPickerHeader: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  listPickerAdd: {
    width: 40,
    height: 40,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  listPickerRow: {
    minHeight: 62,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  listPickerText: {
    flex: 1,
    minWidth: 0,
  },
  listPickerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  listPickerIconAction: {
    width: 38,
    height: 38,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  list: {
    paddingBottom: 140,
  },
  statusNotice: {
    minHeight: 40,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingTop: 20,
    gap: 8,
  },
  emptyIconSurface: {
    width: 60,
    height: 60,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: 4,
  },
  item: {
    borderWidth: 1,
  },
  itemTopRow: {
    direction: "ltr",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  itemInfoColumn: {
    flex: 1,
    minWidth: 0,
  },
  itemBellButton: {
    width: 38,
    height: 38,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  itemNameStack: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  itemInlineMeta: {
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
  },
  combinedCategoryChip: {
    flex: 1,
    minWidth: 0,
    minHeight: 30,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  categoryChipIcon: {
    width: 22,
    height: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  itemIdentityBlock: {
    minWidth: 0,
  },
  bilingualBoxRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  bilingualValueBox: {
    flex: 1,
    minWidth: 0,
    minHeight: 30,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  quantityRow: {
    flex: 0,
    minWidth: 88,
    maxWidth: 116,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    minHeight: 30,
  },
  quantityMiniInput: {
    minWidth: 48,
    maxWidth: 86,
    minHeight: 24,
    borderWidth: 0,
    paddingHorizontal: 4,
    paddingVertical: 2,
    letterSpacing: 0,
    overflow: "hidden",
  },
  itemDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 2,
  },
  itemBottomActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  itemBottomIconButton: {
    flex: 1,
    height: 36,
    minHeight: 36,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  sheet: {
    paddingBottom: 40,
  },
  sheetFieldRow: {
    flexDirection: "row",
    gap: 8,
  },
  sheetServiceField: {
    flex: 1.6,
    minWidth: 0,
  },
  sheetQuantityField: {
    flex: 0.8,
    minWidth: 0,
  },
  priorityDateRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  priorityGroup: {
    flex: 1,
    gap: 6,
  },
  priorityOptions: {
    flexDirection: "row",
    gap: 6,
  },
  priorityChip: {
    flex: 1,
    minWidth: 72,
    height: 40,
    paddingHorizontal: 8,
    flexDirection: "row",
    gap: 5,
    borderWidth: 1,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.18,
    shadowRadius: 5,
    elevation: 3,
  },
  dueDateCompactButton: {
    minWidth: 92,
    flexShrink: 1,
  },
  sheetInput: {
    minHeight: 50,
  },
  sheetInputText: {
    minHeight: 46,
  },
  sheetActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  sheetActionButton: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    borderWidth: 1,
  },
  voiceCard: {
    width: "100%",
    maxWidth: 360,
    borderWidth: 1,
    alignItems: "stretch",
  },
  voiceHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  voiceClose: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  voiceMic: {
    alignSelf: "center",
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  dictationBox: {
    borderWidth: 1,
    minHeight: 116,
  },
  voiceItemLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  voiceItemQuantity: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
    overflow: "hidden",
  },
  voiceItemName: {
    fontSize: 15,
  },
});
