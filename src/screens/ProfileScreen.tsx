import { memo, ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { confirmAction, confirmDelete } from "../services/confirmDelete";
import { Alert, Animated, BackHandler, Linking, Modal, Platform, Pressable, ScrollView, SectionList, StyleSheet, Switch, Text, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import {
  BookOpen,
  BrainCircuit,
  BellRing,
  ChevronLeft,
  ChevronRight,
  DatabaseBackup,
  Download,
  Eraser,
  FileJson,
  Pencil,
  Lightbulb,
  MessageSquarePlus,
  Music,
  Palette,
  Plus,
  RotateCcw,
  ShieldCheck,
  Store,
  Tag,
  Tags,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
} from "lucide-react-native";
import { HowToGuides } from "../components/HowToGuides";
import { AiSettingsForm } from "../components/ui/AiSettingsForm";
import { Button } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { InputField } from "../components/ui/InputField";
import { KeywordChip } from "../components/ui/KeywordChip";
import { MixedLanguageText } from "../components/ui/MixedLanguageText";
import { useDevRenderTimer } from "../hooks/useDevRenderTimer";
import { AiProvider, getAiApiKey, getAiProvider, loadAiSettings, saveAiApiKey, saveAiProvider } from "../services/aiSettings";
import {
  AutoBackupFrequency,
  AutoBackupSettings,
  getAutoBackupSettings,
  getAutoBackupStatus,
  clearGoogleDriveAutomaticBackupStatus,
  disableGoogleDriveAutomaticBackups,
  recordAutomaticBackupSuccess,
  saveAutoBackupSettings,
} from "../services/autoBackup";
import { deleteAllPrivateGoogleDriveBackupData } from "../services/googleDriveBackup";
import {
  BackupTarget,
  createEncryptedPlacesBackup,
  pickAndRestoreEncryptedPlacesBackup,
  pickAndImportSharedPlacesFile,
  sharePlacesWithUsers,
  getLastBackupSkippedPhotos,
  getLastBackupWasEntriesOnly,
} from "../services/backup";
import { LOCAL_BACKUP_FOLDER } from "../services/localBackupStorage";
import {
  reloadTermTranslationCache,
  saveTermTranslationPair,
  translateTermAndCache,
  translateTermsAndCache,
} from "../services/termTranslations";
import { reloadShoppingItemTranslationCache } from "../services/shoppingItemTranslations";
import { getCategoryBilingualParts } from "../services/categoryLabels";
import { clearPlaceCategoriesData, clearPlacesData, clearPlaceTagsData, factoryResetAppData } from "../services/dataReset";
import {
  getProximityNotificationSettings,
  PROXIMITY_RANGE_OPTIONS,
  PROXIMITY_SOUND_OPTIONS,
  ProximityNotificationSound,
  saveProximityNotificationCustomSound,
  saveProximityNotificationRange,
  saveProximityNotificationSound,
  channelSettingsExtras,
  channelSettingsIntent,
} from "../services/notificationSettings";
import { ensureProximityNotificationChannels, reconcileShoppingReminders } from "../services/notifications";
import { pickNotificationRingtone } from "../services/androidRingtonePicker";
import * as IntentLauncher from "expo-intent-launcher";

import { AppLanguage, setAppLanguage } from "../i18n";
import { useCategoriesStore } from "../store/categoriesStore";
import { FeatureRequestItem, FeatureRequestVote, useFeatureRequestStore } from "../store/featureRequestStore";
import { usePlacesStore } from "../store/placesStore";
import { useShoppingListStore } from "../store/shoppingListStore";
import { useTagsStore } from "../store/tagsStore";
import { getTermIdentityKey } from "../services/termFormatting";
import { ThemePreference, useTheme } from "../theme";
import type { TabsParamList } from "../navigation/AppNavigator";
import { BOTTOM_DOCK_BOTTOM_GAP, BOTTOM_TAB_HEIGHT } from "../navigation/bottomDock";

type BackupMode = "backup" | "restore";
type SettingsPage = "home" | "appearance" | "ai" | "notifications" | "categories" | "backup" | "reset" | "featureRequests" | "howTo";
type ResetAction = "places" | "categories" | "tags" | "shopping" | "factory";
type Props = BottomTabScreenProps<TabsParamList, "Profile">;
const SHOW_FEATURE_REQUESTS = false;
const PRIVACY_POLICY_URL = "https://desdenovax.github.io/localscout-privacy/";

export function ProfileScreen({ route }: Props) {
  const { t, i18n } = useTranslation();
  const { colors, typography, spacing, radius, preference, setPreference } = useTheme();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const places = usePlacesStore((state) => state.places);
  const placeCount = usePlacesStore((state) => state.totalCount);
  const hydratePlaces = usePlacesStore((state) => state.hydrate);
  const replacePlaces = usePlacesStore((state) => state.replacePlaces);
  const updatePlace = usePlacesStore((state) => state.updatePlace);
  const categories = useCategoriesStore((state) => state.categories);
  const hydrateCategories = useCategoriesStore((state) => state.hydrate);
  const resetCategories = useCategoriesStore((state) => state.resetCategories);
  const addCategory = useCategoriesStore((state) => state.addCategory);
  const updateCategory = useCategoriesStore((state) => state.updateCategory);
  const deleteCategory = useCategoriesStore((state) => state.deleteCategory);
  const managedTags = useTagsStore((state) => state.tags);
  const hydrateTags = useTagsStore((state) => state.hydrate);
  const resetTags = useTagsStore((state) => state.resetTags);
  const addTag = useTagsStore((state) => state.addTag);
  const updateTag = useTagsStore((state) => state.updateTag);
  const deleteTag = useTagsStore((state) => state.deleteTag);
  const hydrateShoppingLists = useShoppingListStore((state) => state.hydrate);
  const resetShoppingLists = useShoppingListStore((state) => state.resetShoppingLists);
  const refreshShoppingLinks = useShoppingListStore((state) => state.refreshLinks);
  const featureRequests = useFeatureRequestStore((state) => state.requests);
  const hydrateFeatureRequests = useFeatureRequestStore((state) => state.hydrate);
  const addFeatureRequest = useFeatureRequestStore((state) => state.addRequest);
  const voteFeatureRequest = useFeatureRequestStore((state) => state.voteRequest);
  const [page, setPage] = useState<SettingsPage>("home");
  const [howToEntry, setHowToEntry] = useState<string>();
  const [howToReturnPage, setHowToReturnPage] = useState<"home" | "ai">("home");
  const [apiKey, setApiKey] = useState("");
  const [provider, setProvider] = useState<AiProvider>(getAiProvider);
  const [autoBackupSettings, setAutoBackupSettings] = useState<AutoBackupSettings>(getAutoBackupSettings);
  const [proximityRangeMeters, setProximityRangeMeters] = useState(() => getProximityNotificationSettings().rangeMeters);
  const [proximityRangeIsCustom, setProximityRangeIsCustom] = useState(() => getProximityNotificationSettings().rangeIsCustom);
  const [proximityRangeDraft, setProximityRangeDraft] = useState(() => String(getProximityNotificationSettings().rangeMeters));
  const [proximitySound, setProximitySound] = useState<ProximityNotificationSound>(() => getProximityNotificationSettings().sound);
  const [proximityCustomSoundName, setProximityCustomSoundName] = useState(() => getProximityNotificationSettings().customSoundName ?? "");
  const [categoryEnglishDraft, setCategoryEnglishDraft] = useState("");
  const [categoryArabicDraft, setCategoryArabicDraft] = useState("");
  const [tagEnglishDraft, setTagEnglishDraft] = useState("");
  const [tagArabicDraft, setTagArabicDraft] = useState("");
  const [categoryStatus, setCategoryStatus] = useState("");
  const [modalEditType, setModalEditType] = useState<"category" | "tag" | undefined>();
  const [modalEditOriginal, setModalEditOriginal] = useState<string | undefined>();
  const [modalEditEnglishDraft, setModalEditEnglishDraft] = useState("");
  const [modalEditArabicDraft, setModalEditArabicDraft] = useState("");
  const [modalEditError, setModalEditError] = useState("");
  const [managedTermTab, setManagedTermTab] = useState<"category" | "tag">("category");
  const [categorySelectedLetter, setCategorySelectedLetter] = useState("All");
  const [tagSelectedLetter, setTagSelectedLetter] = useState("All");
  const [termAddModalType, setTermAddModalType] = useState<"category" | "tag" | undefined>();
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupActionTarget, setBackupActionTarget] = useState<BackupTarget | undefined>();
  const [backupStatus, setBackupStatus] = useState("");
  const [backupStatusTone, setBackupStatusTone] = useState<"info" | "success" | "error">("info");
  const [backupToastOpacity] = useState(() => new Animated.Value(0));
  const [backupMode, setBackupMode] = useState<BackupMode | undefined>();
  const [resetBusy, setResetBusy] = useState<ResetAction | undefined>();
  const [resetStatus, setResetStatus] = useState("");
  const [featureDraft, setFeatureDraft] = useState("");
  const [featureStatus, setFeatureStatus] = useState("");
  const [featureModalOpen, setFeatureModalOpen] = useState(false);
  const [, setTranslationRefresh] = useState(0);
  const showBackupToast = page === "backup" && backupMode === undefined && Boolean(backupStatus);

  useEffect(() => {
    if (!showBackupToast) {
      backupToastOpacity.stopAnimation();
      backupToastOpacity.setValue(0);
      return;
    }

    backupToastOpacity.setValue(1);
    const timeout = setTimeout(() => {
      Animated.timing(backupToastOpacity, { toValue: 0, duration: 450, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setBackupStatus("");
      });
    }, 2000);
    return () => {
      clearTimeout(timeout);
      backupToastOpacity.stopAnimation();
    };
  }, [backupToastOpacity, showBackupToast, backupStatus]);
  const knownCategories = useMemo(() => uniqueTerms([...categories, ...places.flatMap((place) => place.categories)]), [categories, places]);
  const knownTags = useMemo(() => uniqueTerms([...managedTags, ...places.flatMap((place) => place.keywords)]), [managedTags, places]);
  useEffect(() => {
    if (page !== "categories") return;
    void translateTermsAndCache([...knownCategories, ...knownTags]);
  }, [knownCategories, knownTags, page]);
  const selectedProximitySoundName =
    proximitySound === "custom" ? proximityCustomSoundName || t("notifications.customSoundFallback") : t("notifications.soundDefault");
  useDevRenderTimer("settings categories/tags data", [page, managedTermTab, knownCategories.length, knownTags.length]);

  const closeModalEdit = useCallback(() => {
    setModalEditType(undefined);
    setModalEditOriginal(undefined);
    setModalEditEnglishDraft("");
    setModalEditArabicDraft("");
    setModalEditError("");
  }, []);

  const clearCategoryForm = useCallback(() => {
    setCategoryEnglishDraft("");
    setCategoryArabicDraft("");
  }, []);

  const clearTagForm = useCallback(() => {
    setTagEnglishDraft("");
    setTagArabicDraft("");
  }, []);

  const closeTermAddModal = useCallback(() => {
    setTermAddModalType(undefined);
    clearCategoryForm();
    clearTagForm();
  }, [clearCategoryForm, clearTagForm]);

  const goHome = useCallback(() => {
    setPage("home");
    setBackupMode(undefined);
    setFeatureModalOpen(false);
    closeTermAddModal();
    closeModalEdit();
  }, [closeModalEdit, closeTermAddModal]);

  useEffect(() => {
    if (!route.params?.resetPage) return;
    const resetTimer = setTimeout(goHome, 0);
    return () => clearTimeout(resetTimer);
  }, [goHome, route.params?.resetPage]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        if (modalEditType) {
          closeModalEdit();
          return true;
        }
        if (termAddModalType) {
          closeTermAddModal();
          return true;
        }
        if (backupMode) {
          setBackupMode(undefined);
          return true;
        }
        if (featureModalOpen) {
          setFeatureModalOpen(false);
          return true;
        }
        if (page === "howTo") return false; // The guide reader owns topic and screenshot navigation.
        if (page !== "home") {
          setPage("home");
          return true;
        }
        return false;
      });
      return () => subscription.remove();
    }, [backupMode, closeModalEdit, closeTermAddModal, featureModalOpen, modalEditType, page, termAddModalType])
  );

  useEffect(() => {
    let mounted = true;
    loadAiSettings().then((settings) => {
      if (!mounted) {
        return;
      }
      setApiKey(settings.apiKey);
      setProvider(settings.provider);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const saveApi = useCallback(async (nextKey: string, nextProvider: AiProvider) => {
    saveAiProvider(nextProvider);
    await saveAiApiKey(nextKey, nextProvider);
  }, []);

  const changeAiProvider = useCallback(
    async (nextProvider: AiProvider) => {
      await saveAiApiKey(apiKey, provider);
      saveAiProvider(nextProvider);
      setProvider(nextProvider);
      setApiKey((await getAiApiKey(nextProvider)) ?? "");
    },
    [apiKey, provider]
  );

  const updateProximityRange = (rangeMeters: number, isCustom = false) => {
    saveProximityNotificationRange(rangeMeters, isCustom);
    const savedRange = getProximityNotificationSettings().rangeMeters;
    setProximityRangeMeters(savedRange);
    setProximityRangeIsCustom(isCustom);
    setProximityRangeDraft(String(savedRange));
  };

  const updateProximitySound = (sound: ProximityNotificationSound) => {
    saveProximityNotificationSound(sound);
    setProximitySound(sound);
    void ensureProximityNotificationChannels();
  };

  const chooseCustomProximitySound = async () => {
    try {
      const result = await pickNotificationRingtone(t("notifications.soundPickerTitle"));
      if (result.canceled || !result.uri) {
        return;
      }
      const name = result.name || t("notifications.customSoundFallback");
      saveProximityNotificationCustomSound(result.uri, name);
      setProximitySound("custom");
      setProximityCustomSoundName(name);
      await ensureProximityNotificationChannels();
      // CR-16: Android applies custom notification sounds through the
      // channel's system settings; open that screen right after the pick so
      // the selection actually changes the delivered sound.
      try {
        await IntentLauncher.startActivityAsync(channelSettingsIntent(), { extra: channelSettingsExtras() });
      } catch {
        // Some launchers block the intent; the saved name + note remain,
        // and the user can still reach channel settings manually.
      }
    } catch {
      Alert.alert(t("notifications.soundPickerFailedTitle"), t("notifications.soundPickerFailedBody"));
    }
  };

  const saveCategory = async () => {
    let englishDraft = categoryEnglishDraft.trim();
    let arabicDraft = categoryArabicDraft.trim();
    const sourceTerm = englishDraft || arabicDraft;
    if (!sourceTerm) {
      setCategoryStatus(t("categories.invalid"));
      return;
    }
    if (!englishDraft || !arabicDraft) {
      const pair = await translateTermAndCache(sourceTerm);
      englishDraft = englishDraft || pair?.en || "";
      arabicDraft = arabicDraft || pair?.ar || "";
    }
    if (!englishDraft || !arabicDraft) {
      setCategoryStatus(t("categories.invalid"));
      return;
    }
    const displayTerm = englishDraft;
    const saved = addCategory(displayTerm);
    if (!saved) {
      setCategoryStatus(t("categories.invalid"));
      return;
    }
    saveTermTranslationPair(displayTerm, { en: englishDraft, ar: arabicDraft });
    setCategoryStatus(t("categories.added"));
    setTermAddModalType(undefined);
    clearCategoryForm();
  };

  const saveTag = async () => {
    let englishDraft = tagEnglishDraft.trim();
    let arabicDraft = tagArabicDraft.trim();
    const sourceTerm = englishDraft || arabicDraft;
    if (!sourceTerm) {
      setCategoryStatus(t("tags.invalid"));
      return;
    }
    if (!englishDraft || !arabicDraft) {
      const pair = await translateTermAndCache(sourceTerm);
      englishDraft = englishDraft || pair?.en || "";
      arabicDraft = arabicDraft || pair?.ar || "";
    }
    if (!englishDraft || !arabicDraft) {
      setCategoryStatus(t("tags.invalid"));
      return;
    }
    const displayTerm = englishDraft;
    const saved = addTag(displayTerm);
    if (!saved) {
      setCategoryStatus(t("tags.invalid"));
      return;
    }
    saveTermTranslationPair(displayTerm, { en: englishDraft, ar: arabicDraft });
    setCategoryStatus(t("tags.added"));
    setTermAddModalType(undefined);
    clearTagForm();
  };

  const suggestCategoryArabic = (value: string) => {
    void suggestOtherLanguage(value, "ar", categoryArabicDraft, setCategoryArabicDraft);
  };

  const suggestCategoryEnglish = (value: string) => {
    void suggestOtherLanguage(value, "en", categoryEnglishDraft, setCategoryEnglishDraft);
  };

  const suggestTagArabic = (value: string) => {
    void suggestOtherLanguage(value, "ar", tagArabicDraft, setTagArabicDraft);
  };

  const suggestTagEnglish = (value: string) => {
    void suggestOtherLanguage(value, "en", tagEnglishDraft, setTagEnglishDraft);
  };

  const suggestOtherLanguage = async (
    sourceTerm: string,
    targetLanguage: "en" | "ar",
    currentTargetValue: string,
    setTargetValue: (value: string) => void
  ) => {
    const cleanTerm = sourceTerm.trim();
    if (!cleanTerm || currentTargetValue.trim()) {
      return;
    }

    await translateTermAndCache(cleanTerm);
    const { english, arabic } = getCategoryBilingualParts(cleanTerm);
    const suggestion = targetLanguage === "ar" ? arabic : english;
    if (suggestion && !sameTranslationText(suggestion, cleanTerm)) {
      setTargetValue(suggestion);
    }
  };

  const startCategoryEdit = (category: string) => {
    const { english, arabic } = getCategoryBilingualParts(category);
    setModalEditType("category");
    setModalEditOriginal(category);
    setModalEditEnglishDraft(english);
    setModalEditArabicDraft(arabic);
    setModalEditError("");
  };

  const startTagEdit = (tag: string) => {
    const { english, arabic } = getCategoryBilingualParts(tag);
    setModalEditType("tag");
    setModalEditOriginal(tag);
    setModalEditEnglishDraft(english);
    setModalEditArabicDraft(arabic);
    setModalEditError("");
  };

  const saveModalEdit = () => {
    const englishDraft = modalEditEnglishDraft.trim();
    const arabicDraft = modalEditArabicDraft.trim();
    if (!englishDraft || !arabicDraft || !modalEditOriginal) {
      return;
    }

    const displayTerm = hasArabicScript(modalEditOriginal) ? arabicDraft : englishDraft;
    if (displayTerm !== modalEditOriginal) {
      if (modalEditType === "category") {
        const saved = updateCategory(modalEditOriginal, displayTerm);
        if (!saved) {
          setModalEditError(t("categories.invalid"));
          return;
        }
        updatePlacesForTerm("category", modalEditOriginal, displayTerm);
      } else if (modalEditType === "tag") {
        const saved = updateTag(modalEditOriginal, displayTerm);
        if (!saved) {
          setModalEditError(t("tags.invalid"));
          return;
        }
        updatePlacesForTerm("tag", modalEditOriginal, displayTerm);
      }
    }

    const translationTerm = displayTerm || modalEditOriginal;
    if (!saveTermTranslationPair(translationTerm, { en: englishDraft, ar: arabicDraft })) {
      setModalEditError(modalEditType === "category" ? t("categories.invalid") : t("tags.invalid"));
      return;
    }

    if (modalEditType === "category") {
      setCategoryStatus(t("categories.updated"));
    } else if (modalEditType === "tag") {
      setCategoryStatus(t("tags.updated"));
    }
    setTranslationRefresh((value) => value + 1);
    closeModalEdit();
  };

  const removeCategory = async (category: string) => {
    if (!await confirmDelete(t, category)) return;
    deleteCategory(category);
    updatePlacesForTerm("category", category);
    setCategoryStatus(t("categories.removed"));
  };

  const removeTag = async (tag: string) => {
    if (!await confirmDelete(t, tag)) return;
    deleteTag(tag);
    updatePlacesForTerm("tag", tag);
    setCategoryStatus(t("tags.removed"));
  };

  const updatePlacesForTerm = (type: "category" | "tag", currentTerm: string, nextTerm?: string) => {
    const field = type === "category" ? "categories" : "keywords";
    places.forEach((place) => {
      const terms = place[field];
      if (!terms.some((term) => sameProfileTerm(term, currentTerm))) {
        return;
      }
      const nextTerms = nextTerm
        ? uniqueTerms(terms.map((term) => (sameProfileTerm(term, currentTerm) ? nextTerm : term)))
        : terms.filter((term) => !sameProfileTerm(term, currentTerm));
      updatePlace(place.id, { [field]: nextTerms });
    });
  };

  const runBackupAction = async (action: () => Promise<string>, pendingStatus = "") => {
    setBackupBusy(true);
    setBackupStatusTone("info");
    setBackupStatus(pendingStatus);
    try {
      const status = await action();
      setBackupStatusTone("success");
      setBackupStatus(status);
    } catch (error) {
      // The status line is a friendly mapping of the failure; keep the raw
      // cause in the device log so a failed backup can be diagnosed instead of
      // surfacing only "check the file and try again".
      console.error("[backup] action failed:", error);
      setBackupStatusTone("error");
      setBackupStatus(getBackupErrorMessage(error));
    } finally {
      setBackupBusy(false);
      setBackupActionTarget(undefined);
    }
  };

  const closeBackupModal = () => {
    setBackupMode(undefined);
  };

  const openBackupModal = (mode: BackupMode) => {
    setBackupMode(mode);
    setBackupStatus("");
    setBackupStatusTone("info");
  };

  const getBackupErrorMessage = (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("LOCAL_BACKUP_WRONG_FOLDER")) return t("backup.localWrongFolder");
    if (message.includes("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED")) return t("backup.localRestoreAccess");
    if (message.includes("LOCAL_BACKUP_STORAGE_PERMISSION_REQUIRED")) return t("backup.localStoragePermission");
    if (message.includes("LOCAL_BACKUP_KEY_")) return t("backup.localKeyError");
    if (message.includes("GOOGLE_SIGN_IN_CANCELLED")) {
      return t("backup.googleDriveSignInCanceled");
    }
    if (message.includes("GOOGLE_DRIVE_SCOPE_DENIED")) {
      return t("backup.googleDrivePermissionDenied");
    }
    if (
      message.includes("GOOGLE_DRIVE_AUTH_SETUP_REQUIRED") ||
      message.includes("GOOGLE_DRIVE_AUTO_SIGN_IN_REQUIRED") ||
      message.includes("GOOGLE_DRIVE_TOKEN_TIMEOUT") ||
      message.includes("GOOGLE_DRIVE_TOKEN_MISSING") ||
      message.includes("DEVELOPER_ERROR")
    ) {
      return t("backup.googleDriveAuthSetupNeeded");
    }
    if (message.includes("GOOGLE_DRIVE_401") || message.includes("GOOGLE_DRIVE_403")) {
      return t("backup.googleDrivePermissionDenied");
    }
    if (message.includes("GOOGLE_DRIVE_KEY_MISSING") || message.includes("GOOGLE_DRIVE_KEY_INVALID")) {
      return t("backup.googleDriveKeyError");
    }
    if (message.includes("GOOGLE_DRIVE_") || message.includes("Network request failed")) {
      return t("backup.googleDriveNetworkError");
    }
    return t("backup.error");
  };

  const getBackupStatusColor = () => {
    if (backupStatusTone === "error") {
      return colors.danger;
    }
    if (backupStatusTone === "success") {
      return colors.success;
    }
    return colors.textMuted;
  };

  const runBackupChoice = (target: BackupTarget) => {
    const mode = backupMode;
    if (!mode) {
      return;
    }

    const pendingStatus = target === "googleDrive" ? t(mode === "backup" ? "backup.googleDriveSaving" : "backup.googleDriveRestoring") : "";

    setBackupActionTarget(target);
    void runBackupAction(async () => {
      if (mode === "backup") {
        const result = await createEncryptedPlacesBackup(places, target);
        closeBackupModal();
        const skipped = getLastBackupSkippedPhotos();
        let base = target === "googleDrive" ? t("backup.googleDriveBackupReady") : t("backup.localBackupReady");
        if (getLastBackupWasEntriesOnly()) {
          base = `${base} ${t("backup.entriesOnly")}`;
        }
        if (result.cleanupWarning) {
          base = `${base} ${t("backup.cleanupWarning")}`;
        }
        return skipped > 0 ? `${base} ${t("backup.photosSkipped", { count: skipped })}` : base;
      }

      const result = await pickAndRestoreEncryptedPlacesBackup(target);
      if (result.canceled) {
        if ("empty" in result && result.empty) {
          closeBackupModal();
          return target === "googleDrive" ? t("backup.googleDriveEmpty") : t("backup.localBackupMissing");
        }
        return t("backup.importCanceled");
      }
      if (result.restoredDatabase) {
        // CR-01: the restore coordinator committed places inside its single
        // durable transaction; rehydrate the store from the committed state
        // instead of writing the whole table a second time.
        await hydratePlaces();
      } else {
        await replacePlaces(result.places);
      }
      hydrateCategories();
      hydrateTags();
      hydrateShoppingLists();
      // CR-14: reconcile reminders with the restored dataset — stale
      // reminders for removed items are dropped and eligible items are
      // scheduled, converging to exactly one reminder per item.
      await reconcileShoppingReminders(useShoppingListStore.getState().getNotificationItems(), { replaceAll: true });
      hydrateFeatureRequests();
      refreshShoppingLinks();
      reloadTermTranslationCache();
      reloadShoppingItemTranslationCache();
      closeBackupModal();
      return target === "googleDrive"
        ? t("backup.googleDriveRestored", { count: result.places.length })
        : t("backup.imported", { count: result.places.length });
    }, pendingStatus);
  };

  const updateAutoBackupFrequency = (frequency: AutoBackupFrequency) => {
    const next = { ...autoBackupSettings, frequency };
    saveAutoBackupSettings(next);
    setAutoBackupSettings(next);
  };

  const toggleAutomaticBackup = (target: BackupTarget, enabled: boolean) => {
    const settingKey = target === "local" ? "localEnabled" : "googleDriveEnabled";
    if (!enabled) {
      const next = { ...autoBackupSettings, [settingKey]: false };
      saveAutoBackupSettings(next);
      setAutoBackupSettings(next);
      return;
    }

    void runBackupAction(
      async () => {
        const result = await createEncryptedPlacesBackup(places, target, { interactive: true, retention: 1, kind: "automatic" });
        const skippedPhotos = getLastBackupSkippedPhotos();
        if (skippedPhotos > 0) {
          void skippedPhotos; // surfaced on next manual backup status; auto flow keeps terse success
        }
        recordAutomaticBackupSuccess(target, Date.now(), result.cleanupWarning);
        const next = { ...autoBackupSettings, [settingKey]: true };
        saveAutoBackupSettings(next);
        setAutoBackupSettings(next);
        const message = t("backup.autoEnabled", { target: t(target === "local" ? "backup.local" : "backup.googleDrive") });
        return result.cleanupWarning ? `${message} ${t("backup.cleanupWarning")}` : message;
      },
      target === "googleDrive" ? t("backup.googleDriveSaving") : t("backup.autoPreparing")
    );
  };

  const deleteGoogleDriveBackups = async () => {
    if (!await confirmAction({ title: t("backup.deleteDriveTitle"), message: t("backup.deleteDriveConfirm"),
      cancelLabel: t("common.cancel"), confirmLabel: t("backup.deleteDriveAction") })) return;
    void runBackupAction(async () => {
      await disableGoogleDriveAutomaticBackups();
      setAutoBackupSettings(getAutoBackupSettings());
      const result = await deleteAllPrivateGoogleDriveBackupData();
      clearGoogleDriveAutomaticBackupStatus();
      return result.disconnected ? t("backup.deleteDriveSuccess") : t("backup.deleteDriveDisconnectWarning");
    }, t("backup.deleteDrivePending"));
  };

  const formatAutomaticBackupTime = (target: BackupTarget) => {
    const targetStatus = getAutoBackupStatus()[target];
    if (targetStatus.lastError) {
      if (targetStatus.lastError.includes("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED")) return t("backup.localRestoreAccess");
      if (targetStatus.lastError.includes("LOCAL_BACKUP_STORAGE_PERMISSION_REQUIRED")) return t("backup.localStoragePermission");
      return targetStatus.lastError.includes("GOOGLE_DRIVE_AUTO_SIGN_IN_REQUIRED")
        ? t("backup.autoGoogleSignInRequired")
        : t("backup.autoFailed");
    }
    if (!targetStatus.lastSuccessAt) return t("backup.autoNever");
    const lastSuccess = t("backup.autoLastSuccess", { date: new Date(targetStatus.lastSuccessAt).toLocaleString() });
    return targetStatus.cleanupWarning ? `${lastSuccess} · ${t("backup.cleanupWarning")}` : lastSuccess;
  };

  const shareEntries = () => {
    void runBackupAction(async () => {
      await sharePlacesWithUsers(places);
      return t("backup.sharedEntriesReady");
    }, t("backup.sharePreparing"));
  };

  const importSharedEntries = () => {
    void runBackupAction(async () => {
      const result = await pickAndImportSharedPlacesFile();
      if (result.canceled) {
        return t("backup.importCanceled");
      }
      await hydratePlaces();
      refreshShoppingLinks();
      const imported = t("backup.sharedImported", { count: result.places.length });
      return result.skippedCount ? `${imported} ${t("backup.sharedImportSkipped", { count: result.skippedCount })}` : imported;
    });
  };

  const runResetAction = async (action: ResetAction, titleKey: string, bodyKey: string, successKey: string, task: () => Promise<void>) => {
    if (!await confirmAction({ title: t(titleKey), message: t(bodyKey),
      cancelLabel: t("common.cancel"), confirmLabel: t("reset.confirmButton") })) return;
    setResetBusy(action);
    setResetStatus("");
    void task()
      .then(() => setResetStatus(t(successKey)))
      .catch(() => setResetStatus(t("reset.error")))
      .finally(() => setResetBusy(undefined));
  };

  const resetPlacesData = () =>
    runResetAction("places", "reset.placesTitle", "reset.placesConfirm", "reset.placesDone", async () => {
      await clearPlacesData();
      await hydratePlaces();
      refreshShoppingLinks();
    });

  const resetCategoryData = () =>
    runResetAction("categories", "reset.categoriesTitle", "reset.categoriesConfirm", "reset.categoriesDone", async () => {
      await clearPlaceCategoriesData();
      resetCategories();
      await hydratePlaces();
    });

  const resetTagData = () =>
    runResetAction("tags", "reset.tagsTitle", "reset.tagsConfirm", "reset.tagsDone", async () => {
      await clearPlaceTagsData();
      resetTags();
      await hydratePlaces();
    });

  const resetShoppingData = () =>
    runResetAction("shopping", "reset.shoppingTitle", "reset.shoppingConfirm", "reset.shoppingDone", async () => {
      resetShoppingLists();
    });

  const factoryResetData = () =>
    runResetAction("factory", "reset.factoryTitle", "reset.factoryConfirm", "reset.factoryDone", async () => {
      await factoryResetAppData();
      await hydratePlaces();
      hydrateCategories();
      hydrateTags();
      hydrateShoppingLists();
      hydrateFeatureRequests();
      refreshShoppingLinks();
      setApiKey("");
      setProvider("google");
      await setAppLanguage("ar");
      setPreference("system");
    });

  const renderHome = () => (
    <>
      <View style={[styles.detailHeader, { paddingHorizontal: spacing.md, paddingTop: spacing.md }]}>
        <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.xl, flex: 1 }}>{t("profile.title")}</Text>
      </View>
      <ScrollView
        style={styles.pageScroll}
        contentContainerStyle={[styles.content, { padding: spacing.md, paddingTop: spacing.lg, gap: spacing.lg }]}
      >
        <SettingsSection title={t("settings.section.preferences")}>
          <SettingsRow
            color={colors.primaryGlass}
            icon={<Palette size={24} color={colors.primary} />}
            title={t("settings.appearance.title")}
            subtitle={`${t(`profile.theme.${preference}`)} · ${i18n.language.toUpperCase()}`}
            onPress={() => setPage("appearance")}
          />
          <SettingsRow
            color={colors.accentSoft}
            icon={<BrainCircuit size={24} color={colors.accent} />}
            title={t("settings.ai.title")}
            subtitle={t(`aiProvider.${provider}`)}
            onPress={() => setPage("ai")}
          />
          <SettingsRow
            color={colors.successSoft}
            icon={<BellRing size={24} color={colors.success} />}
            title={t("settings.notifications.title")}
            subtitle={t("settings.notifications.subtitle", {
              range: proximityRangeMeters,
              sound: selectedProximitySoundName,
            })}
            onPress={() => setPage("notifications")}
          />
          <SettingsRow
            color={colors.categoryGlass}
            icon={<Tags size={24} color={colors.category} />}
            title={t("settings.categories.title")}
            subtitle={t("settings.categories.subtitle", { categories: knownCategories.length, tags: knownTags.length })}
            onPress={() => setPage("categories")}
            last
          />
        </SettingsSection>
        <SettingsSection title={t("settings.section.data")}>
          <SettingsRow
            color={colors.warningSoft}
            icon={<DatabaseBackup size={24} color={colors.warning} />}
            title={t("backup.title")}
            subtitle={t("backup.count", { count: placeCount })}
            onPress={() => setPage("backup")}
          />
          <SettingsRow
            color={colors.dangerSoft}
            icon={<Eraser size={24} color={colors.danger} />}
            title={t("reset.title")}
            subtitle={t("reset.subtitle")}
            onPress={() => setPage("reset")}
            last
          />
        </SettingsSection>
        <SettingsSection title={t("settings.section.support")}>
          <SettingsRow
            color={colors.primarySoft}
            icon={<BookOpen size={24} color={colors.primary} />}
            title={t("howTo.title")}
            subtitle={t("howTo.subtitle")}
            onPress={() => { setHowToEntry(undefined); setHowToReturnPage("home"); setPage("howTo"); }}
          />
          <SettingsRow
            color={colors.primaryGlass}
            icon={<ShieldCheck size={24} color={colors.primary} />}
            title={t("settings.privacyPolicy.title")}
            subtitle={t("settings.privacyPolicy.subtitle")}
            onPress={() => {
              void Linking.openURL(PRIVACY_POLICY_URL).catch(() =>
                Alert.alert(t("settings.privacyPolicy.title"), t("settings.privacyPolicy.openFailed")),
              );
            }}
            last={!SHOW_FEATURE_REQUESTS}
          />
          {SHOW_FEATURE_REQUESTS ? (
            <SettingsRow
              color={colors.warningSoft}
              icon={<Lightbulb size={24} color={colors.warning} />}
              title={t("featureRequests.title")}
              subtitle={t("featureRequests.subtitle")}
              onPress={() => setPage("featureRequests")}
              last
            />
          ) : null}
        </SettingsSection>
      </ScrollView>
    </>
  );

  const renderAppearance = () => (
    <SettingsDetail title={t("settings.appearance.title")} onBack={goHome}>
      <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}>{t("profile.language")}</Text>
      <View style={[styles.chips, { gap: spacing.sm }]}>
        {(["ar", "en"] as AppLanguage[]).map((language) => (
          <KeywordChip
            key={language}
            label={language.toUpperCase()}
            selected={i18n.language === language}
            onPress={() => setAppLanguage(language)}
          />
        ))}
      </View>
      <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}>{t("profile.theme")}</Text>
      <View style={[styles.chips, { gap: spacing.sm }]}>
        {(["system", "light", "dark"] as ThemePreference[]).map((value) => (
          <KeywordChip
            key={value}
            label={t(`profile.theme.${value}`)}
            selected={preference === value}
            onPress={() => setPreference(value)}
          />
        ))}
      </View>
    </SettingsDetail>
  );

  const renderAi = () => (
    <SettingsDetail title={t("settings.ai.title")} onBack={goHome}>
      <Button title={t("howTo.googleKeyHelp")} variant="quiet" wrapText icon={<BookOpen size={18} />}
        onPress={() => { setHowToEntry("google-ai-key"); setHowToReturnPage("ai"); setPage("howTo"); }} />
      <AiSettingsForm
        apiKey={apiKey}
        provider={provider}
        onApiKeyChange={setApiKey}
        onProviderChange={changeAiProvider}
        onCommit={saveApi}
      />
    </SettingsDetail>
  );

  const renderNotifications = () => (
    <SettingsDetail title={t("settings.notifications.title")} onBack={goHome}>
      <View style={{ gap: spacing.sm }}>
        <View style={[styles.row, { alignItems: "center", gap: spacing.sm }]}>
          <View style={[styles.smallIconBadge, { backgroundColor: colors.primaryGlass }]}>
            <BellRing size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}>
              {t("notifications.rangeTitle")}
            </Text>
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm }}>
              {t("notifications.rangeBody")}
            </Text>
          </View>
        </View>
        <View style={[styles.chips, { gap: spacing.sm }]}>
          {PROXIMITY_RANGE_OPTIONS.map((range) => (
            <KeywordChip
              key={range}
              label={t("notifications.rangeMeters", { range })}
              selected={!proximityRangeIsCustom && proximityRangeMeters === range}
              onPress={() => updateProximityRange(range)}
            />
          ))}
          <KeywordChip
            label={t("notifications.rangeCustom")}
            selected={proximityRangeIsCustom}
            onPress={() => setProximityRangeIsCustom(true)}
          />
        </View>
        {proximityRangeIsCustom ? (
          <>
            <View style={[styles.row, { gap: spacing.sm }]}>
              <InputField
                value={proximityRangeDraft}
                onChangeText={(value) => setProximityRangeDraft(value.replace(/[^\d]/g, ""))}
                keyboardType="number-pad"
                placeholder={t("notifications.customRangePlaceholder")}
                outerStyle={{ flex: 1, minWidth: 0 }}
              />
              <Button
                title={t("common.save")}
                onPress={() => updateProximityRange(Number(proximityRangeDraft), true)}
                variant="secondary"
              />
            </View>
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}>
              {t("notifications.rangeLimit")}
            </Text>
          </>
        ) : null}
      </View>
      <View style={{ gap: spacing.sm }}>
        <View style={[styles.row, { alignItems: "center", gap: spacing.sm }]}>
          <View style={[styles.smallIconBadge, { backgroundColor: colors.primaryGlass }]}>
            <Music size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}>
              {t("notifications.soundTitle")}
            </Text>
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm }}>
              {t("notifications.soundBody")}
            </Text>
          </View>
        </View>
        <View style={[styles.chips, { gap: spacing.sm }]}>
          {PROXIMITY_SOUND_OPTIONS.map((sound) => (
            <KeywordChip
              key={sound.key}
              label={t(sound.labelKey)}
              selected={proximitySound === sound.key}
              onPress={() => {
                if (sound.key === "custom") {
                  void chooseCustomProximitySound();
                  return;
                }
                updateProximitySound(sound.key);
              }}
            />
          ))}
        </View>
        {proximitySound === "custom" ? (
          <Text
            style={{
              color: colors.textMuted,
              fontFamily: font.regular,
              fontSize: typography.size.sm,
              lineHeight: typography.lineHeight.sm,
            }}
          >
            {t("notifications.customSoundNote")}
          </Text>
        ) : null}
      </View>
    </SettingsDetail>
  );

  const renderCategories = () => (
    <SettingsDetail
      title={t("categories.title")}
      onBack={goHome}
      scrollable={false}
      contentStyle={[styles.categoriesDetailContent, { paddingBottom: BOTTOM_TAB_HEIGHT + BOTTOM_DOCK_BOTTOM_GAP + spacing.sm }]}
      sectionStyle={[styles.categoriesDetailSection, { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, gap: spacing.sm }]}
    >
      <View style={[styles.categoriesIntro, { gap: spacing.xs, paddingHorizontal: spacing.xs }]}>
        <Text
          style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm, lineHeight: typography.lineHeight.sm }}
        >
          {t("categories.body")}
        </Text>
      </View>
      {categoryStatus ? (
        <Text
          style={{
            color: categoryStatus === t("categories.invalid") || categoryStatus === t("tags.invalid") ? colors.danger : colors.success,
            fontFamily: font.medium,
            fontSize: typography.size.sm,
          }}
        >
          {categoryStatus}
        </Text>
      ) : null}
      <View style={[styles.row, { gap: spacing.xs }]}>
        <Button
          title={t("categories.shopTypes")}
          onPress={() => setManagedTermTab("category")}
          variant={managedTermTab === "category" ? "primary" : "ghost"}
          icon={<Store size={18} color={managedTermTab === "category" ? colors.surface : colors.primary} />}
          style={styles.flexButton}
        />
        <Button
          title={t("tags.title")}
          onPress={() => setManagedTermTab("tag")}
          variant={managedTermTab === "tag" ? "primary" : "ghost"}
          icon={<Tag size={18} color={managedTermTab === "tag" ? colors.surface : colors.primary} />}
          style={styles.flexButton}
        />
      </View>
      {managedTermTab === "category" ? (
        <TermManagerBlock
          addLabel={t("categories.addCategory")}
          deleteLabel={t("common.delete")}
          editLabel={t("common.edit")}
          onDelete={removeCategory}
          onEdit={startCategoryEdit}
          onOpenAdd={() => {
            clearCategoryForm();
            setCategoryStatus("");
            setTermAddModalType("category");
          }}
          onSelectedLetterChange={setCategorySelectedLetter}
          selectedLetter={categorySelectedLetter}
          terms={knownCategories}
          tone="category"
        />
      ) : (
        <TermManagerBlock
          addLabel={t("tags.addTag")}
          deleteLabel={t("common.delete")}
          editLabel={t("common.edit")}
          onDelete={removeTag}
          onEdit={startTagEdit}
          onOpenAdd={() => {
            clearTagForm();
            setCategoryStatus("");
            setTermAddModalType("tag");
          }}
          onSelectedLetterChange={setTagSelectedLetter}
          selectedLetter={tagSelectedLetter}
          terms={knownTags}
          tone="tag"
        />
      )}
    </SettingsDetail>
  );

  const renderBackup = () => (
    <SettingsDetail title={t("backup.title")} onBack={goHome}>
      {Platform.OS === "android" ? (
        <View style={[styles.backupFormat, { backgroundColor: colors.surfaceGlass, borderColor: colors.glassBorder, padding: spacing.md, gap: spacing.sm, flexDirection: "column", alignItems: "stretch" }]}>
          <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}>{t("backup.localFolderTitle")}</Text>
          <Text style={{ color: colors.text, fontFamily: font.medium, fontSize: typography.size.sm }}>{LOCAL_BACKUP_FOLDER}</Text>
          <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm }}>{t("backup.localFolderHint")}</Text>
          <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}>{t("backup.localFolderPrivacy")}</Text>
        </View>
      ) : null}
      <View
        style={[
          styles.autoBackupCard,
          {
            backgroundColor: colors.surfaceGlass,
            borderColor: colors.glassBorder,
            borderRadius: radius.lg,
            padding: spacing.md,
            gap: spacing.md,
          },
        ]}
      >
        <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}>{t("backup.autoTitle")}</Text>
        <View style={[styles.autoBackupRow, { gap: spacing.sm }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontFamily: font.medium, fontSize: typography.size.sm }}>{t("backup.autoLocal")}</Text>
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}>
              {formatAutomaticBackupTime("local")}
            </Text>
          </View>
          <Switch
            value={autoBackupSettings.localEnabled}
            onValueChange={(enabled) => toggleAutomaticBackup("local", enabled)}
            disabled={backupBusy}
            trackColor={{ false: colors.border, true: colors.primaryGlass }}
            thumbColor={autoBackupSettings.localEnabled ? colors.primary : colors.textMuted}
          />
        </View>
        <View style={[styles.autoBackupRow, { gap: spacing.sm }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontFamily: font.medium, fontSize: typography.size.sm }}>{t("backup.autoGoogleDrive")}</Text>
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}>
              {formatAutomaticBackupTime("googleDrive")}
            </Text>
          </View>
          <Switch
            value={autoBackupSettings.googleDriveEnabled}
            onValueChange={(enabled) => toggleAutomaticBackup("googleDrive", enabled)}
            disabled={backupBusy}
            trackColor={{ false: colors.border, true: colors.primaryGlass }}
            thumbColor={autoBackupSettings.googleDriveEnabled ? colors.primary : colors.textMuted}
          />
        </View>
        <Text style={{ color: colors.text, fontFamily: font.medium, fontSize: typography.size.sm }}>{t("backup.autoFrequency")}</Text>
        <View style={[styles.chips, { gap: spacing.sm }]}>
          {(["daily", "weekly", "monthly"] as AutoBackupFrequency[]).map((frequency) => (
            <KeywordChip
              key={frequency}
              label={t(`backup.frequency.${frequency}`)}
              selected={autoBackupSettings.frequency === frequency}
              onPress={() => updateAutoBackupFrequency(frequency)}
            />
          ))}
        </View>
        <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}>{t("backup.autoRetention")}</Text>
      </View>
      <View style={[styles.backupActionRow, { gap: spacing.sm }]}>
        <Button
          title={t("backup.backup")}
          onPress={() => openBackupModal("backup")}
          disabled={placeCount === 0 || backupBusy}
          loading={backupBusy}
          variant="secondary"
          icon={<Download size={18} color={colors.secondary} />}
          wrapText
          style={{ flex: 1, minWidth: 0, minHeight: 64, paddingHorizontal: spacing.sm }}
        />
        <Button
          title={t("backup.restore")}
          onPress={() => openBackupModal("restore")}
          disabled={backupBusy}
          variant="ghost"
          icon={<Upload size={18} color={colors.primary} />}
          wrapText
          style={{ flex: 1, minWidth: 0, minHeight: 64, paddingHorizontal: spacing.sm }}
        />
      </View>
      <View style={[styles.backupActionRow, { gap: spacing.sm }]}>
        <Button
          title={t("backup.shareEntries")}
          onPress={shareEntries}
          disabled={backupBusy || placeCount === 0}
          variant="ghost"
          icon={<MessageSquarePlus size={18} color={colors.primary} />}
          wrapText
          style={{ flex: 1, minWidth: 0, minHeight: 64, paddingHorizontal: spacing.sm }}
        />
        <Button
          title={t("backup.importShared")}
          onPress={importSharedEntries}
          disabled={backupBusy}
          variant="ghost"
          icon={<Upload size={18} color={colors.primary} />}
          wrapText
          style={{ flex: 1, minWidth: 0, minHeight: 64, paddingHorizontal: spacing.sm }}
        />
      </View>
      <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm }}>
        {t("backup.count", { count: placeCount })}
      </Text>
      <View
        style={[
          styles.backupFormat,
          { backgroundColor: colors.surfaceGlass, borderColor: colors.glassBorder, padding: spacing.sm, gap: spacing.xs },
        ]}
      >
        <FileJson size={18} color={colors.textMuted} />
        <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs, flex: 1 }}>
          {t("backup.security")}
        </Text>
      </View>
      <Text
        style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs, lineHeight: typography.lineHeight.xs }}
      >
        {t("backup.deleteDriveDescription")}
      </Text>
      <Button
        title={t("backup.deleteDriveAction")}
        onPress={deleteGoogleDriveBackups}
        disabled={backupBusy}
        loading={backupBusy && backupStatus === t("backup.deleteDrivePending")}
        variant="danger"
        icon={<Trash2 size={18} color={colors.surface} />}
      />
    </SettingsDetail>
  );

  const renderReset = () => (
    <SettingsDetail title={t("reset.title")} onBack={goHome}>
      <Text
        style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm, lineHeight: typography.lineHeight.sm }}
      >
        {t("reset.body")}
      </Text>
      {resetStatus ? (
        <Text
          style={{
            color: resetStatus === t("reset.error") ? colors.danger : colors.success,
            fontFamily: font.medium,
            fontSize: typography.size.sm,
          }}
        >
          {resetStatus}
        </Text>
      ) : null}
      <Button
        title={t("reset.clearPlaces")}
        onPress={resetPlacesData}
        disabled={Boolean(resetBusy) || placeCount === 0}
        loading={resetBusy === "places"}
        variant="danger"
        icon={<Trash2 size={18} color={colors.surface} />}
      />
      <Button
        title={t("reset.clearCategories")}
        onPress={resetCategoryData}
        disabled={Boolean(resetBusy)}
        loading={resetBusy === "categories"}
        variant="ghost"
        icon={<RotateCcw size={18} color={colors.primary} />}
      />
      <Button
        title={t("reset.clearTags")}
        onPress={resetTagData}
        disabled={Boolean(resetBusy)}
        loading={resetBusy === "tags"}
        variant="ghost"
        icon={<RotateCcw size={18} color={colors.primary} />}
      />
      <Button
        title={t("reset.clearShopping")}
        onPress={resetShoppingData}
        disabled={Boolean(resetBusy)}
        loading={resetBusy === "shopping"}
        variant="ghost"
        icon={<Trash2 size={18} color={colors.primary} />}
      />
      <View style={[styles.backupFormat, { borderColor: colors.danger, padding: spacing.sm, gap: spacing.xs }]}>
        <Trash2 size={18} color={colors.danger} />
        <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs, flex: 1 }}>
          {t("reset.factoryWarning")}
        </Text>
      </View>
      <Button
        title={t("reset.factory")}
        onPress={factoryResetData}
        disabled={Boolean(resetBusy)}
        loading={resetBusy === "factory"}
        variant="danger"
        icon={<Trash2 size={18} color={colors.surface} />}
      />
    </SettingsDetail>
  );

  const submitFeatureRequest = () => {
    const added = addFeatureRequest(featureDraft);
    if (!added) {
      setFeatureStatus(t("featureRequests.invalid"));
      return;
    }
    setFeatureDraft("");
    setFeatureStatus(t("featureRequests.added"));
    setFeatureModalOpen(false);
  };

  const renderFeatureRequests = () => (
    <SettingsDetail title={t("featureRequests.title")} onBack={goHome} framed={false}>
      <View
        style={[
          styles.featureIntro,
          { backgroundColor: colors.primaryGlass, borderColor: colors.primary, borderRadius: radius.lg, padding: spacing.md },
        ]}
      >
        <MessageSquarePlus size={24} color={colors.surface} />
        <Text
          style={{
            color: colors.surface,
            fontFamily: font.semiBold,
            fontSize: typography.size.md,
            lineHeight: typography.lineHeight.md,
            flex: 1,
          }}
        >
          {t("featureRequests.intro")}
        </Text>
      </View>
      {featureStatus ? (
        <Text
          style={{
            color: featureStatus === t("featureRequests.invalid") ? colors.danger : colors.success,
            fontFamily: font.medium,
            fontSize: typography.size.sm,
          }}
        >
          {featureStatus}
        </Text>
      ) : null}
      <View style={{ gap: spacing.md }}>
        {featureRequests.map((request) => (
          <FeatureRequestCard key={request.id} request={request} onVote={(vote) => voteFeatureRequest(request.id, vote)} />
        ))}
      </View>
      <Button
        title={t("featureRequests.submit")}
        onPress={() => {
          setFeatureStatus("");
          setFeatureModalOpen(true);
        }}
        icon={<Plus size={18} color={colors.surface} />}
      />
    </SettingsDetail>
  );

  const renderPage = () => {
    if (page === "howTo") return <HowToGuides initialGuideId={howToEntry} onClose={() => setPage(howToReturnPage)} />;
    if (page === "appearance") return renderAppearance();
    if (page === "ai") return renderAi();
    if (page === "notifications") return renderNotifications();
    if (page === "categories") return renderCategories();
    if (page === "backup") return renderBackup();
    if (page === "reset") return renderReset();
    if (SHOW_FEATURE_REQUESTS && page === "featureRequests") return renderFeatureRequests();
    return renderHome();
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      {renderPage()}
      {showBackupToast ? (
        <Animated.View
          accessibilityLiveRegion="polite"
          pointerEvents="none"
          style={[
            styles.backupToast,
            {
              opacity: backupToastOpacity,
              backgroundColor: colors.surfaceGlassStrong,
              borderColor: colors.glassBorder,
              borderRadius: radius.md,
              padding: spacing.md,
              marginHorizontal: spacing.md,
            },
          ]}
        >
          <Text style={{ color: getBackupStatusColor(), fontFamily: font.medium, fontSize: typography.size.sm }}>{backupStatus}</Text>
        </Animated.View>
      ) : null}
      <Modal visible={backupMode !== undefined} transparent animationType="fade" onRequestClose={closeBackupModal}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceGlassStrong,
                borderColor: colors.glassBorder,
                padding: spacing.md,
                gap: spacing.md,
                shadowColor: colors.shadow,
              },
            ]}
          >
            <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.lg }}>
              {backupMode === "backup" ? t("backup.backupChoice") : t("backup.restoreChoice")}
            </Text>
            {backupStatus ? (
              <Text
                style={{
                  color: getBackupStatusColor(),
                  fontFamily: font.medium,
                  fontSize: typography.size.sm,
                  lineHeight: typography.lineHeight.sm,
                }}
              >
                {backupStatus}
              </Text>
            ) : null}
            {backupMode === "restore" && Platform.OS === "android" ? (
              <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm }}>{t("backup.localRestoreHelp")}</Text>
            ) : null}
            <Button
              title={backupMode === "backup" ? t("backup.localBackup") : t("backup.localRestore")}
              onPress={() => runBackupChoice("local")}
              disabled={backupBusy || (backupMode === "backup" && placeCount === 0)}
              loading={backupBusy && backupActionTarget === "local"}
              variant="secondary"
              icon={
                backupMode === "backup" ? <Download size={18} color={colors.secondary} /> : <Upload size={18} color={colors.secondary} />
              }
            />
            <Button
              title={t("backup.googleDrive")}
              onPress={() => runBackupChoice("googleDrive")}
              disabled={backupBusy || (backupMode === "backup" && placeCount === 0)}
              loading={backupBusy && backupActionTarget === "googleDrive"}
              variant="ghost"
              icon={backupMode === "backup" ? <Download size={18} color={colors.primary} /> : <Upload size={18} color={colors.primary} />}
            />
            <Button title={t("common.cancel")} onPress={closeBackupModal} variant="ghost" disabled={backupBusy} />
          </View>
        </View>
      </Modal>
      <Modal visible={featureModalOpen} transparent animationType="fade" onRequestClose={() => setFeatureModalOpen(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceGlassStrong,
                borderColor: colors.glassBorder,
                padding: spacing.md,
                gap: spacing.md,
                shadowColor: colors.shadow,
              },
            ]}
          >
            <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.lg }}>{t("featureRequests.submit")}</Text>
            <InputField
              value={featureDraft}
              onChangeText={(value) => {
                setFeatureDraft(value);
                setFeatureStatus("");
              }}
              placeholder={t("featureRequests.placeholder")}
              multiline
            />
            <View style={[styles.row, { gap: spacing.sm }]}>
              <Button title={t("common.save")} onPress={submitFeatureRequest} disabled={!featureDraft.trim()} style={styles.flexButton} />
              <Button title={t("common.cancel")} onPress={() => setFeatureModalOpen(false)} variant="ghost" style={styles.flexButton} />
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={termAddModalType !== undefined} transparent animationType="fade" onRequestClose={closeTermAddModal}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceGlassStrong,
                borderColor: colors.glassBorder,
                padding: spacing.md,
                gap: spacing.md,
                shadowColor: colors.shadow,
              },
            ]}
          >
            <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.lg }}>
              {termAddModalType === "category" ? t("categories.addCategory") : t("tags.addTag")}
            </Text>
            <Text
              style={{
                color: colors.textMuted,
                fontFamily: font.regular,
                fontSize: typography.size.sm,
                lineHeight: typography.lineHeight.sm,
              }}
            >
              {t("categories.editBilingualHint")}
            </Text>
            <Text style={{ color: colors.text, fontFamily: typography.fonts.en.semiBold, fontSize: typography.size.sm }}>
              {t("categories.englishName")}
            </Text>
            <InputField
              value={termAddModalType === "category" ? categoryEnglishDraft : tagEnglishDraft}
              onBlur={() =>
                termAddModalType === "category" ? suggestCategoryArabic(categoryEnglishDraft) : suggestTagArabic(tagEnglishDraft)
              }
              onChangeText={(value) => {
                if (termAddModalType === "category") {
                  setCategoryEnglishDraft(value);
                } else {
                  setTagEnglishDraft(value);
                }
                setCategoryStatus("");
              }}
              placeholder={termAddModalType === "category" ? t("categories.placeholder") : t("tags.placeholder")}
              textAlign="left"
              style={{ fontFamily: typography.fonts.en.regular, writingDirection: "ltr" }}
            />
            <Text
              style={{
                color: colors.text,
                fontFamily: typography.fonts.ar.semiBold,
                fontSize: typography.size.sm,
                textAlign: "right",
                writingDirection: "rtl",
              }}
            >
              {t("categories.arabicName")}
            </Text>
            <InputField
              value={termAddModalType === "category" ? categoryArabicDraft : tagArabicDraft}
              onBlur={() =>
                termAddModalType === "category" ? suggestCategoryEnglish(categoryArabicDraft) : suggestTagEnglish(tagArabicDraft)
              }
              onChangeText={(value) => {
                if (termAddModalType === "category") {
                  setCategoryArabicDraft(value);
                } else {
                  setTagArabicDraft(value);
                }
                setCategoryStatus("");
              }}
              placeholder={t("categories.arabicName")}
              textAlign="right"
              style={{ fontFamily: typography.fonts.ar.regular, writingDirection: "rtl" }}
            />
            <View style={[styles.row, { gap: spacing.sm }]}>
              <Button
                title={termAddModalType === "category" ? t("categories.addCategory") : t("tags.addTag")}
                onPress={termAddModalType === "category" ? saveCategory : saveTag}
                disabled={
                  termAddModalType === "category"
                    ? !categoryEnglishDraft.trim() && !categoryArabicDraft.trim()
                    : !tagEnglishDraft.trim() && !tagArabicDraft.trim()
                }
                icon={<Plus size={18} color={colors.surface} />}
                style={styles.flexButton}
              />
              <Button title={t("common.cancel")} onPress={closeTermAddModal} variant="ghost" style={styles.flexButton} />
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={modalEditType !== undefined} transparent animationType="fade" onRequestClose={closeModalEdit}>
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceGlassStrong,
                borderColor: colors.glassBorder,
                padding: spacing.md,
                gap: spacing.md,
                shadowColor: colors.shadow,
              },
            ]}
          >
            <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.lg }}>
              {modalEditType === "category" ? t("categories.editCategory") : t("tags.editTag")}
            </Text>
            <Text
              style={{
                color: colors.textMuted,
                fontFamily: font.regular,
                fontSize: typography.size.sm,
                lineHeight: typography.lineHeight.sm,
              }}
            >
              {t("categories.editBilingualHint")}
            </Text>
            <Text style={{ color: colors.text, fontFamily: typography.fonts.en.semiBold, fontSize: typography.size.sm }}>
              {t("categories.englishName")}
            </Text>
            <InputField
              value={modalEditEnglishDraft}
              onChangeText={(value) => {
                setModalEditEnglishDraft(value);
                setModalEditError("");
              }}
              placeholder={t("categories.englishName")}
              textAlign="left"
              style={{ fontFamily: typography.fonts.en.regular, writingDirection: "ltr" }}
            />
            <Text
              style={{
                color: colors.text,
                fontFamily: typography.fonts.ar.semiBold,
                fontSize: typography.size.sm,
                textAlign: "right",
                writingDirection: "rtl",
              }}
            >
              {t("categories.arabicName")}
            </Text>
            <InputField
              value={modalEditArabicDraft}
              onChangeText={(value) => {
                setModalEditArabicDraft(value);
                setModalEditError("");
              }}
              placeholder={t("categories.arabicName")}
              textAlign="right"
              style={{ fontFamily: typography.fonts.ar.regular, writingDirection: "rtl" }}
            />
            {modalEditError ? (
              <Text style={{ color: colors.danger, fontFamily: font.medium, fontSize: typography.size.sm }}>{modalEditError}</Text>
            ) : null}
            <View style={[styles.row, { gap: spacing.sm }]}>
              <Button
                title={t("common.save")}
                onPress={saveModalEdit}
                disabled={!modalEditEnglishDraft.trim() || !modalEditArabicDraft.trim()}
                style={styles.flexButton}
              />
              <Button title={t("common.cancel")} onPress={closeModalEdit} variant="ghost" style={styles.flexButton} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function SettingsDetail({
  children,
  contentStyle,
  framed = true,
  onBack,
  scrollable = true,
  sectionStyle,
  title,
}: {
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  framed?: boolean;
  onBack: () => void;
  scrollable?: boolean;
  sectionStyle?: StyleProp<ViewStyle>;
  title: string;
}) {
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const { t, i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;

  // The page header stays put: it is rendered beside the scroll container, not
  // inside it, so scrolling the settings content never hides the way back.
  const header = (
    <View style={[styles.detailHeader, { gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.md }]}>
      <IconButton
        accessibilityLabel={t("common.back")}
        icon={i18n.language === "ar" ? <ChevronRight size={22} color={colors.primary} /> : <ChevronLeft size={22} color={colors.primary} />}
        onPress={onBack}
        radius={radius.md}
        size={44}
      />
      <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.xl, flex: 1 }}>{title}</Text>
    </View>
  );

  const content = framed ? (
    <View
      style={[
        styles.section,
        !scrollable && styles.detailFixedSection,
        {
          backgroundColor: colors.surfaceGlass,
          borderColor: colors.glassBorder,
          borderRadius: radius.lg,
          padding: spacing.md,
          gap: spacing.md,
          shadowColor: colors.shadow,
        },
        elevation.glass,
        sectionStyle,
      ]}
    >
      {children}
    </View>
  ) : (
    children
  );

  if (!scrollable) {
    return (
      <View style={styles.screen}>
        {header}
        <View style={[styles.content, styles.detailContentFixed, { padding: spacing.md, gap: spacing.md }, contentStyle]}>{content}</View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {header}
      <ScrollView
        style={styles.pageScroll}
        contentContainerStyle={[styles.content, { padding: spacing.md, gap: spacing.md }, contentStyle]}
      >
        {content}
      </ScrollView>
    </View>
  );
}

function TermManagerBlock({
  addLabel,
  deleteLabel,
  editLabel,
  onDelete,
  onEdit,
  onOpenAdd,
  onSelectedLetterChange,
  selectedLetter,
  terms,
  tone,
}: {
  addLabel: string;
  deleteLabel: string;
  editLabel: string;
  onDelete: (term: string) => void;
  onEdit: (term: string) => void;
  onOpenAdd: () => void;
  onSelectedLetterChange: (letter: string) => void;
  selectedLetter: string;
  terms: string[];
  tone: "category" | "tag";
}) {
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const { t, i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const accentColor = tone === "category" ? colors.category : colors.tag;
  const termSections = groupManagedTermsByLetter(terms);
  const alphabet = ["All", ...termSections.map((section) => section.title)];
  const visibleSections = selectedLetter === "All" ? termSections : termSections.filter((section) => section.title === selectedLetter);

  useEffect(() => {
    if (selectedLetter === "All" || termSections.some((section) => section.title === selectedLetter)) {
      return;
    }
    onSelectedLetterChange("All");
  }, [onSelectedLetterChange, selectedLetter, termSections]);

  return (
    <View style={[styles.termBlock, styles.termBlockOpen, { gap: spacing.sm }]}>
      <Button compact title={addLabel} onPress={onOpenAdd} icon={<Plus size={18} color={colors.surface} />} style={styles.termAddButton} />
      <View style={styles.termListShell}>
        <View style={[styles.termAlphabetStrip, { borderColor: colors.border }]}>
          {alphabet.map((letter) => {
            const selected = selectedLetter === letter;
            return (
              <Pressable
                key={letter}
                accessibilityRole="button"
                onPress={() => onSelectedLetterChange(letter)}
                style={[
                  styles.termAlphabetItem,
                  {
                    backgroundColor: selected ? accentColor : "transparent",
                  },
                ]}
              >
                <Text
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                  numberOfLines={1}
                  style={{
                    color: selected ? colors.surface : colors.textMuted,
                    fontFamily: selected ? font.bold : font.medium,
                    fontSize: letter === "All" ? 8 : 11,
                    textAlign: "center",
                  }}
                >
                  {letter.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <SectionList
          sections={visibleSections}
          keyExtractor={(item) => `${tone}-${item}`}
          ListEmptyComponent={
            <Text
              style={{
                color: colors.textMuted,
                fontFamily: font.regular,
                fontSize: typography.size.sm,
                lineHeight: typography.lineHeight.sm,
                paddingHorizontal: spacing.sm,
                paddingTop: spacing.lg,
                textAlign: i18n.language === "ar" ? "right" : "left",
              }}
            >
              {t(tone === "category" ? "categories.empty" : "tags.empty")}
            </Text>
          }
          renderSectionHeader={({ section }) => (
            <Text style={[styles.termSectionHeader, { color: accentColor, fontFamily: font.bold, fontSize: typography.size.sm }]}>
              {section.title}
            </Text>
          )}
          renderItem={({ item: term }) => (
            <View
              style={[
                styles.categoryRow,
                {
                  backgroundColor: colors.surfaceGlass,
                  borderColor: colors.glassBorder,
                  borderRadius: radius.md,
                  padding: spacing.xs,
                  gap: spacing.xs,
                  marginBottom: spacing.xs,
                  shadowColor: colors.shadow,
                },
                elevation.soft,
              ]}
            >
              <ManagedTermName term={term} tone={tone} />
              <View style={[styles.termActionColumn, { gap: spacing.xs }]}>
                <IconButton
                  accessibilityLabel={editLabel}
                  icon={<Pencil size={17} color={accentColor} />}
                  onPress={() => onEdit(term)}
                  radius={12}
                  size={34}
                  tone={tone === "category" ? "primary" : "secondary"}
                />
                <IconButton
                  accessibilityLabel={deleteLabel}
                  icon={<Trash2 size={17} color={colors.danger} />}
                  onPress={() => onDelete(term)}
                  radius={12}
                  size={34}
                  tone="danger"
                />
              </View>
            </View>
          )}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          updateCellsBatchingPeriod={35}
          windowSize={7}
          removeClippedSubviews
          style={styles.termListContent}
          contentContainerStyle={styles.termListContentContainer}
        />
      </View>
    </View>
  );
}

const ManagedTermName = memo(function ManagedTermName({ term, tone }: { term: string; tone: "category" | "tag" }) {
  const { colors, typography, spacing, radius } = useTheme();
  const { english, arabic } = getCategoryBilingualParts(term);
  const accentColor = tone === "category" ? colors.category : colors.tag;
  const softColor = tone === "category" ? colors.categoryGlass : colors.tagGlass;
  const borderColor = tone === "category" ? colors.categoryBorder : colors.tagBorder;
  const isArabicTerm = hasArabicScript(term);
  const englishValue = english && !sameTranslationText(english, arabic) ? english : isArabicTerm ? "" : english;
  const arabicValue = arabic && !sameTranslationText(english, arabic) ? arabic : isArabicTerm ? arabic : "";

  return (
    <View
      style={[
        styles.managedTermName,
        {
          backgroundColor: softColor,
          borderColor,
          borderRadius: radius.md,
          gap: spacing.xs,
          paddingHorizontal: spacing.sm,
          paddingVertical: spacing.xs,
        },
      ]}
    >
      <View style={[styles.managedTermLine, { gap: spacing.xs }]}>
        <Text style={{ color: accentColor, fontFamily: typography.fonts.en.bold, fontSize: 10, minWidth: 20 }}>EN</Text>
        {englishValue ? (
          <MixedLanguageText numberOfLines={1} weight="semiBold" style={{ color: colors.text, fontSize: typography.size.sm, flex: 1 }}>
            {englishValue}
          </MixedLanguageText>
        ) : (
          <Text
            numberOfLines={1}
            style={{ color: colors.textMuted, fontFamily: typography.fonts.en.medium, fontSize: typography.size.xs, flex: 1 }}
          >
            Translation pending
          </Text>
        )}
      </View>
      <View style={[styles.managedTermLine, { gap: spacing.xs }]}>
        <Text style={{ color: accentColor, fontFamily: typography.fonts.en.bold, fontSize: 10, minWidth: 20 }}>AR</Text>
        {arabicValue ? (
          <MixedLanguageText
            numberOfLines={1}
            weight="semiBold"
            style={{ color: colors.text, fontSize: typography.size.sm, flex: 1, writingDirection: "rtl", textAlign: "right" }}
          >
            {arabicValue}
          </MixedLanguageText>
        ) : (
          <Text
            numberOfLines={1}
            style={{
              color: colors.textMuted,
              fontFamily: typography.fonts.ar.medium,
              fontSize: typography.size.xs,
              flex: 1,
              writingDirection: "rtl",
              textAlign: "right",
            }}
          >
            الترجمة قيد التجهيز
          </Text>
        )}
      </View>
    </View>
  );
});

function FeatureRequestCard({ onVote, request }: { onVote: (vote: FeatureRequestVote) => void; request: FeatureRequestItem }) {
  const { colors, typography, spacing, radius, elevation } = useTheme();
  const { t, i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const title = request.titleKey ? t(request.titleKey) : (request.title ?? t("featureRequests.untitled"));
  const statusColor = request.status === "inProgress" ? colors.warning : request.status === "planned" ? colors.secondary : colors.textMuted;

  return (
    <View
      style={[
        styles.featureCard,
        {
          backgroundColor: colors.surfaceGlass,
          borderColor: colors.glassBorder,
          borderRadius: radius.lg,
          padding: spacing.md,
          gap: spacing.md,
          shadowColor: colors.shadow,
        },
        elevation.soft,
      ]}
    >
      <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.md, lineHeight: typography.lineHeight.md }}>
        {title}
      </Text>
      <View style={[styles.featureFooter, { gap: spacing.sm }]}>
        <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.sm, minWidth: 38 }}>{request.votes}</Text>
        <VoteButton
          active={request.userVote === "up"}
          accessibilityLabel={t("featureRequests.upvote")}
          icon={<ThumbsUp size={22} color={request.userVote === "up" ? colors.surface : colors.text} />}
          onPress={() => onVote("up")}
        />
        <VoteButton
          active={request.userVote === "down"}
          accessibilityLabel={t("featureRequests.downvote")}
          icon={<ThumbsDown size={22} color={request.userVote === "down" ? colors.surface : colors.text} />}
          onPress={() => onVote("down")}
        />
        <View style={styles.featureStatusSpacer} />
        <Text style={{ color: statusColor, fontFamily: font.bold, fontSize: typography.size.xs }}>
          {t(`featureRequests.status.${request.status}`)}
        </Text>
      </View>
    </View>
  );
}

function VoteButton({
  accessibilityLabel,
  active,
  icon,
  onPress,
}: {
  accessibilityLabel: string;
  active: boolean;
  icon: ReactNode;
  onPress: () => void;
}) {
  const { radius } = useTheme();

  return (
    <IconButton
      accessibilityLabel={accessibilityLabel}
      icon={icon}
      onPress={onPress}
      radius={radius.md}
      size={42}
      tone={active ? "primary" : "ghost"}
    />
  );
}

function SettingsSection({ children, title }: { children: ReactNode; title: string }) {
  const { colors, typography, spacing, radius, elevation, elevation3d } = useTheme();
  const { i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar.semiBold : typography.fonts.en.semiBold;

  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={[styles.sectionLabel, { color: colors.textMuted, fontFamily: font, fontSize: typography.size.xs }]}>
        {title.toUpperCase()}
      </Text>
      <View>
        <View
          style={[
            styles.menuCard,
            {
              backgroundColor: colors.surfaceGlass,
              borderColor: colors.glassBorder,
              borderRadius: radius.lg,
              shadowColor: colors.shadow,
              shadowOpacity: elevation3d.resting.shadowOpacity,
              shadowRadius: elevation3d.resting.shadowRadius,
            },
            elevation.glass,
          ]}
        >
          {children}
        </View>
      </View>
    </View>
  );
}

function SettingsRow({
  color,
  icon,
  last,
  onPress,
  subtitle,
  title,
}: {
  color: string;
  icon: ReactNode;
  last?: boolean;
  onPress: () => void;
  subtitle?: string;
  title: string;
}) {
  const { colors, typography, spacing } = useTheme();
  const { i18n } = useTranslation();
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        {
          borderBottomColor: colors.separator,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
          opacity: pressed ? 0.72 : 1,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.md,
        },
      ]}
    >
      <View style={[styles.iconBadge, { backgroundColor: color, borderColor: colors.glassBorder }]}>{icon}</View>
      <View style={[styles.rowText, { gap: spacing.xs }]}>
        <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.sm }} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <ChevronRight size={22} color={colors.textMuted} />
    </Pressable>
  );
}

function uniqueTerms(terms: string[]) {
  const seen = new Set<string>();
  return terms
    .map((term) => term.trim())
    .filter((term) => {
      const key = getTermIdentityKey(term);
      if (!term || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.localeCompare(b));
}

function groupManagedTermsByLetter(terms: string[]) {
  const groups = new Map<string, { label: string; term: string }[]>();
  terms.forEach((term) => {
    const { english, arabic } = getCategoryBilingualParts(term);
    const label = english || arabic || term;
    const letter = label.trim().charAt(0).toUpperCase() || "#";
    const group = groups.get(letter) ?? [];
    group.push({ label, term });
    groups.set(letter, group);
  });

  return Array.from(groups.entries())
    .sort(([first], [second]) => first.localeCompare(second))
    .map(([title, data]) => ({
      title,
      data: data.sort((first, second) => first.label.localeCompare(second.label)).map((entry) => entry.term),
    }));
}

function sameProfileTerm(first: string, second: string) {
  return getTermIdentityKey(first) === getTermIdentityKey(second);
}

function hasArabicScript(value: string) {
  return /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/.test(value);
}

function sameTranslationText(first: string, second: string) {
  return getTermIdentityKey(first) === getTermIdentityKey(second);
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  // The scroll region of a settings page: takes the space left under the
  // pinned header instead of pushing it off screen.
  pageScroll: {
    flex: 1,
  },
  content: {
    paddingBottom: 120,
  },
  detailContentFixed: {
    flex: 1,
    paddingBottom: 0,
  },
  categoriesDetailContent: {
    paddingHorizontal: 10,
  },
  section: {
    borderWidth: 1,
  },
  categoriesDetailSection: {
    overflow: "hidden",
  },
  categoriesIntro: {
    flexShrink: 0,
  },
  detailFixedSection: {
    flex: 1,
    minHeight: 0,
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
  },

  sectionLabel: {
    letterSpacing: 0.8,
    paddingHorizontal: 4,
  },
  menuCard: {
    borderWidth: 1,
    position: "relative",
  },

  menuRow: {
    minHeight: 86,
    flexDirection: "row",
    alignItems: "center",
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  smallIconBadge: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: {
    flex: 1,
    paddingHorizontal: 14,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  flexButton: {
    flex: 1,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  termBlock: {
    borderWidth: 1,
    flex: 1,
    minHeight: 0,
  },
  termBlockOpen: {
    borderWidth: 0,
    borderRadius: 0,
  },
  termAddButton: {
    minHeight: 42,
    paddingHorizontal: 12,
    flexShrink: 0,
  },
  termListShell: {
    flex: 1,
    minHeight: 0,
    flexDirection: "row",
    alignItems: "stretch",
  },
  termAlphabetStrip: {
    width: 30,
    alignSelf: "stretch",
    borderRightWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    paddingVertical: 2,
  },
  termAlphabetItem: {
    width: 24,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 1,
  },
  termListContent: {
    flex: 1,
    paddingLeft: 6,
    minWidth: 0,
  },
  termListContentContainer: {
    paddingBottom: 48,
  },
  termSectionHeader: {
    paddingBottom: 5,
    paddingTop: 1,
  },
  categoryRow: {
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  managedTermName: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
  },
  managedTermLine: {
    flexDirection: "row",
    alignItems: "center",
  },
  termActionColumn: {
    width: 36,
    alignItems: "center",
  },

  autoBackupCard: {
    borderWidth: 1,
  },
  autoBackupRow: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
  },
  backupActionRow: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  backupFormat: {
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  backupToast: {
    position: "absolute",
    bottom: 20,
    left: 0,
    right: 0,
    zIndex: 10,
    borderWidth: 1,
    elevation: 8,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
  },
  flexText: {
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
    borderRadius: 24,
    borderWidth: 1,
    elevation: 12,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.18,
    shadowRadius: 30,
  },
  featureIntro: {
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  featureCard: {
    borderWidth: 1,
    elevation: 2,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 5,
  },
  featureFooter: {
    flexDirection: "row",
    alignItems: "center",
  },
  featureStatusSpacer: {
    flex: 1,
  },
});
