import {
  retainPhoto,
  releasePhoto,
  releasePhotos,
  compressAndStorePhoto,
  cropPhotoToCache,
  normalizePhotoForReview,
  PhotoCrop,
} from "../services/photos";
import { requestPhotoCleanup, usePlacesStore } from "../store/placesStore";
import { getDataGeneration, isDataGenerationCurrent } from "../services/dataMaintenance";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Image, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import {
  Check,
  FileText,
  ImagePlus,
  LocateFixed,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Tags,
  Trash2,
  Type,
  X,
  Zap,
  ZapOff,
} from "lucide-react-native";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useFocusEffect } from "@react-navigation/native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { LinearGradient } from "expo-linear-gradient";
import { Button, getButtonPalette } from "../components/ui/Button";
import { IconButton } from "../components/ui/IconButton";
import { InputField } from "../components/ui/InputField";
import { KeywordChip } from "../components/ui/KeywordChip";
import { LocalScoutMap } from "../components/map/MapView";
import { useCamera } from "../hooks/useCamera";
import { getCanonicalCategory, getCategoryDisplayLabel } from "../services/categoryLabels";
import { getMissingPlaceField } from "../services/placeForm";
import { distanceMeters, enrichLocationCountry, getCurrentLocation } from "../services/location";
import { translateTermsAndCache } from "../services/termTranslations";
import { getFuzzySuggestions } from "../services/fuzzyMatch";
import { extractPlaceDetailsFromPhoto, extractPlaceDetailsFromPhotos, type ExtractedPlacePhotoDetails } from "../services/photoExtraction";
import { getPlacePhoneNumbers, normalizePhoneNumbers } from "../services/placePhones";
import { getLocalizedSuggestionTerms } from "../services/suggestionTerms";
import { formatCustomTerm, getTermCompactIdentityKey } from "../services/termFormatting";
import { useAppFeedbackStore } from "../store/appFeedbackStore";
import { useCategoriesStore } from "../store/categoriesStore";
import { useCenterActionStore } from "../store/centerActionStore";
import { useShoppingListStore } from "../store/shoppingListStore";
import { useTagsStore } from "../store/tagsStore";
import { useTheme } from "../theme";
import { Place, PlaceLocation } from "../types/place";
import { TabsParamList } from "../navigation/AppNavigator";
import { hasPlacePhotoEvidence, isManualPhotoVerified, samePlaceName, type ManualPhotoProof } from "../services/manualPlaces";
import { confirmDelete } from "../services/confirmDelete";
import { ConfirmationDialog } from "../components/ui/ConfirmationDialog";
import { PhotoIdentityReview } from "../components/ui/PhotoIdentityReview";
import { dismissManualPlaceVerification } from "../services/notifications";
import { BOTTOM_DOCK_BOTTOM_GAP, BOTTOM_TAB_HEIGHT, getBottomDockStyle } from "../navigation/bottomDock";

type Props = BottomTabScreenProps<TabsParamList, "AddPlace">;
type PhotoTarget = "place" | "menu";
const CAMERA_ZOOM_MAX = 0.5;
const CAMERA_ZOOM_PINCH_FACTOR = 0.45;
const CAMERA_ZOOM_PRESETS = [0, 0.2, 0.35, 0.5];
type CameraFlash = "off" | "auto" | "on";
type ReturnTabName = NonNullable<NonNullable<TabsParamList["AddPlace"]>["returnTo"]>;
type CameraShot = {
  live?: boolean;
  captureLocation?: PlaceLocation;
  uri: string;
  target: PhotoTarget;
  id: string;
};
type PhotoReview = {
  live?: boolean;
  captureLocation?: PlaceLocation;
  id: string;
  uri: string;
  originalUri: string;
  target: PhotoTarget;
  cropMode: "crop" | "review";
  crop?: PhotoCrop;
};
type CropSelection = { x: number; y: number; width: number; height: number };
type Size = { width: number; height: number };
type Rect = Size & { x: number; y: number };
type CropGestureMode = "move" | "draw" | "topLeft" | "topRight" | "bottomLeft" | "bottomRight";

export function AddPlaceScreen({ route, navigation }: Props) {
  const { t, i18n } = useTranslation();
  const { colors, mode, typography, spacing, radius, elevation, elevation3d } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarStyle = useMemo(
    () => getBottomDockStyle({ bottomInset: insets.bottom, mode, glow: colors.glow, raised: elevation.raised }),
    [colors.glow, elevation.raised, insets.bottom, mode]
  );
  const font = i18n.language === "ar" ? typography.fonts.ar : typography.fonts.en;
  const formScrollRef = useRef<ScrollView | null>(null);
  const centerActionRef = useRef<() => void>(() => undefined);
  const { CameraView, cameraRef, permission, requestPermission, captureRaw, pickFromGallery } = useCamera();
  const places = usePlacesStore((state) => state.places);
  const getPlaceAsync = usePlacesStore((state) => state.getPlaceAsync);
  const addPlace = usePlacesStore((state) => state.addPlace);
  const updatePlace = usePlacesStore((state) => state.updatePlace);
  const deletePlace = usePlacesStore((state) => state.deletePlace);
  const showMessage = useAppFeedbackStore((state) => state.showMessage);
  const addManagedCategory = useCategoriesStore((state) => state.addCategory);
  const managedCategories = useCategoriesStore((state) => state.categories);
  const addManagedTag = useTagsStore((state) => state.addTag);
  const managedTags = useTagsStore((state) => state.tags);
  const setCenterAction = useCenterActionStore((state) => state.setCenterAction);
  const clearCenterAction = useCenterActionStore((state) => state.clearCenterAction);
  const refreshLinks = useShoppingListStore((state) => state.refreshLinks);
  const editingPlaceId = route.params?.placeId;
  const snapshotEditing = places.find((place) => place.id === editingPlaceId);
  const [loadedEditing, setLoadedEditing] = useState<{ placeId: string; place: Place } | undefined>(
    snapshotEditing && editingPlaceId ? { placeId: editingPlaceId, place: snapshotEditing } : undefined
  );
  const editing = snapshotEditing ?? (loadedEditing && loadedEditing.placeId === editingPlaceId ? loadedEditing.place : undefined);
  const [photos, setPhotos] = useState<string[]>([]);
  const [manualEntry, setManualEntry] = useState(false);
  const [photoProofs, setPhotoProofs] = useState<ManualPhotoProof[]>([]);
  const [verificationPhotoRemoved, setVerificationPhotoRemoved] = useState(false);
  const [identityReviews, setIdentityReviews] = useState<{ uri: string; details: ExtractedPlacePhotoDetails; captureLocation?: PlaceLocation; generation: number; oldName: string; oldLocation?: PlaceLocation }[]>([]);
  const [manualPhotoName, setManualPhotoName] = useState("");
  const [usePhotoLocation, setUsePhotoLocation] = useState(false);
  const photoCaptureLocations = useRef(new Map<string, PlaceLocation>());
  const attachedPhotos = useRef(photos);
  attachedPhotos.current = photos;
  const reserveVerificationSlot = manualEntry && (editing ? editing.needsPhotoVerification === true : photoProofs.length === 0);
  const handledManualRequest = useRef<number | undefined>(undefined);
  const handledVerificationRequest = useRef<string | undefined>(undefined);
  const initializedEditingRequest = useRef<string | undefined>(undefined);
  const [preparedEditingRequest, setPreparedEditingRequest] = useState<string | undefined>(undefined);
  const [location, setLocation] = useState<PlaceLocation | undefined>();
  const [locationStatus, setLocationStatus] = useState("");
  const [mapCameraTarget, setMapCameraTarget] = useState<{ location: PlaceLocation; request: number }>();
  const focusMapLocation = useCallback((nextLocation: PlaceLocation) => {
    setLocation(nextLocation);
    setMapCameraTarget((current) => ({ location: nextLocation, request: (current?.request ?? 0) + 1 }));
  }, []);
  const [placeName, setPlaceName] = useState("");
  const formIdentity = useRef({ name: placeName, location, manualEntry });
  formIdentity.current = { name: placeName, location, manualEntry };
  const [keywordInput, setKeywordInput] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [photoSuggestedCategories, setPhotoSuggestedCategories] = useState<string[]>([]);
  const [photoSuggestedKeywords, setPhotoSuggestedKeywords] = useState<string[]>([]);
  const [phoneNumbers, setPhoneNumbers] = useState<string[]>([""]);
  const [openTime, setOpenTime] = useState("");
  const [closeTime, setCloseTime] = useState("");
  const [showOpenPicker, setShowOpenPicker] = useState(false);
  const [showClosePicker, setShowClosePicker] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [locating, setLocating] = useState(false);
  const [formScrollEnabled, setFormScrollEnabled] = useState(true);
  const [extractingPhotoInfo, setExtractingPhotoInfo] = useState(false);
  const [retryingPhotoInfo, setRetryingPhotoInfo] = useState(false);
  const [photoInfoStatus, setPhotoInfoStatus] = useState("");
  const [formStatus, setFormStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [previewPhotoUri, setPreviewPhotoUri] = useState<string | undefined>();
  const [photoReview, setPhotoReview] = useState<PhotoReview | undefined>();
  const [photoReviewSaving, setPhotoReviewSaving] = useState(false);
  const [cameraCapturing, setCameraCapturing] = useState(false);
  const [cameraShots, setCameraShots] = useState<CameraShot[]>([]);
  const [cameraShotPreviewOpen, setCameraShotPreviewOpen] = useState(false);
  const [pendingPhotoReviews, setPendingPhotoReviews] = useState<CameraShot[]>([]);
  const [reviewShellSize, setReviewShellSize] = useState<Size>({ width: 0, height: 0 });
  const [reviewImageSize, setReviewImageSize] = useState<Size | undefined>();
  const [cropSelection, setCropSelection] = useState<CropSelection>({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
  const cropSelectionRef = useRef(cropSelection);
  const [menuPhotos, setMenuPhotos] = useState<string[]>([]);
  const [photoSourceTarget, setPhotoSourceTarget] = useState<PhotoTarget | undefined>(undefined);
  const [cameraZoom, setCameraZoom] = useState(0);
  const [cameraFlash, setCameraFlash] = useState<CameraFlash>("auto");
  const [cameraTarget, setCameraTarget] = useState<PhotoTarget>("place");
  const [, setAiNamedPlace] = useState(false);
  const cameraZoomRef = useRef(0);
  const pinchStartZoomRef = useRef(0);
  const canonicalTermPool = useMemo(
    () => [...managedCategories, ...managedTags, ...categories, ...keywords],
    [managedCategories, managedTags, categories, keywords]
  );
  const suggestions = getFuzzySuggestions(keywordInput, 5, managedCategories);
  const visiblePhotoSuggestedCategories = useMemo(
    () => getLocalizedSuggestionTerms(photoSuggestedCategories, i18n.language),
    [i18n.language, photoSuggestedCategories]
  );
  const visiblePhotoSuggestedKeywords = useMemo(
    () => getLocalizedSuggestionTerms(photoSuggestedKeywords, i18n.language),
    [i18n.language, photoSuggestedKeywords]
  );
  const reviewImageRect = useMemo(() => getContainedRect(reviewShellSize, reviewImageSize), [reviewImageSize, reviewShellSize]);
  const reviewShots = useMemo(() => {
    if (!photoReview) {
      return pendingPhotoReviews;
    }
    return [
      {
        id: photoReview.id,
        uri: photoReview.originalUri,
        target: photoReview.target,
        live: photoReview.live,
      },
      ...pendingPhotoReviews,
    ];
  }, [pendingPhotoReviews, photoReview]);
  const cropBox = useSharedValue<CropSelection>({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
  const cropStartBox = useSharedValue<CropSelection>({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
  const cropRectShared = useSharedValue<Rect>({ x: 0, y: 0, width: 1, height: 1 });

  useEffect(() => {
    cropBox.value = cropSelection;
  }, [cropBox, cropSelection]);

  useEffect(() => {
    if (reviewImageRect) {
      cropRectShared.value = reviewImageRect;
    }
  }, [cropRectShared, reviewImageRect]);

  const commitCropSelection = useCallback((selection: CropSelection) => {
    setCropSelection(selection);
  }, []);

  const cropFrameStyle = useAnimatedStyle(() => {
    const rect = cropRectShared.value;
    const box = cropBox.value;
    return {
      left: rect.x + box.x * rect.width,
      top: rect.y + box.y * rect.height,
      width: box.width * rect.width,
      height: box.height * rect.height,
    };
  });

  const cropScrimTopStyle = useAnimatedStyle(() => {
    const rect = cropRectShared.value;
    const box = cropBox.value;
    return { height: box.y * rect.height };
  });

  const cropScrimBottomStyle = useAnimatedStyle(() => {
    const rect = cropRectShared.value;
    const box = cropBox.value;
    return {
      top: rect.y + (box.y + box.height) * rect.height,
      height: (1 - box.y - box.height) * rect.height,
    };
  });

  const cropScrimLeftStyle = useAnimatedStyle(() => {
    const rect = cropRectShared.value;
    const box = cropBox.value;
    return {
      width: box.x * rect.width,
      height: box.height * rect.height,
    };
  });

  const cropScrimRightStyle = useAnimatedStyle(() => {
    const rect = cropRectShared.value;
    const box = cropBox.value;
    return {
      left: rect.x + (box.x + box.width) * rect.width,
      width: (1 - box.x - box.width) * rect.width,
      height: box.height * rect.height,
    };
  });

  const cropHandleTopLeftStyle = useAnimatedStyle(() => {
    const rect = cropRectShared.value;
    const box = cropBox.value;
    return {
      left: rect.x + box.x * rect.width - 17,
      top: rect.y + box.y * rect.height - 17,
    };
  });

  const cropHandleTopRightStyle = useAnimatedStyle(() => {
    const rect = cropRectShared.value;
    const box = cropBox.value;
    return {
      left: rect.x + (box.x + box.width) * rect.width - 17,
      top: rect.y + box.y * rect.height - 17,
    };
  });

  const cropHandleBottomLeftStyle = useAnimatedStyle(() => {
    const rect = cropRectShared.value;
    const box = cropBox.value;
    return {
      left: rect.x + box.x * rect.width - 17,
      top: rect.y + (box.y + box.height) * rect.height - 17,
    };
  });

  const cropHandleBottomRightStyle = useAnimatedStyle(() => {
    const rect = cropRectShared.value;
    const box = cropBox.value;
    return {
      left: rect.x + (box.x + box.width) * rect.width - 17,
      top: rect.y + (box.y + box.height) * rect.height - 17,
    };
  });

  const cropGestures = useMemo(() => {
    const createCropGesture = (mode: CropGestureMode) =>
      Gesture.Pan()
        .minDistance(1)
        .onBegin(() => {
          "worklet";
          cropStartBox.value = cropBox.value;
        })
        .onUpdate((event) => {
          "worklet";
          cropBox.value = getNextCropSelectionWorklet(
            cropStartBox.value,
            mode,
            event.translationX,
            event.translationY,
            cropRectShared.value
          );
        })
        .onEnd(() => {
          "worklet";
          runOnJS(commitCropSelection)(cropBox.value);
        });

    return {
      move: createCropGesture("move"),
      topLeft: createCropGesture("topLeft"),
      topRight: createCropGesture("topRight"),
      bottomLeft: createCropGesture("bottomLeft"),
      bottomRight: createCropGesture("bottomRight"),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commitCropSelection]);

  useEffect(() => {
    cropSelectionRef.current = cropSelection;
  }, [cropSelection]);

  useEffect(() => {
    if (!editingPlaceId || snapshotEditing) {
      return;
    }
    let cancelled = false;
    getPlaceAsync(editingPlaceId)
      .then((place) => {
        if (!cancelled && place) {
          setLoadedEditing({ placeId: editingPlaceId, place });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [editingPlaceId, getPlaceAsync, snapshotEditing]);

  useEffect(() => {
    if (!photoReview?.uri) {
      setReviewImageSize(undefined);
      return;
    }
    // A fast photo switch used to let photo A's late getImageSize result
    // land while photo B was displayed, corrupting the crop geometry
    // (audit P2). Commit only if the reviewed URI is unchanged.
    const requestedUri = photoReview.uri;
    setCropSelection({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
    let cancelled = false;
    getImageSize(requestedUri)
      .then((size) => {
        if (!cancelled) {
          setReviewImageSize(size);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReviewImageSize(undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [photoReview?.uri]);

  useEffect(() => {
    cameraZoomRef.current = cameraZoom;
  }, [cameraZoom]);

  useEffect(() => {
    navigation.setOptions({ tabBarStyle: cameraActive ? { ...tabBarStyle, display: "none" } : tabBarStyle });
    return () => {
      navigation.setOptions({ tabBarStyle });
    };
  }, [cameraActive, navigation, tabBarStyle]);

  const scrollToTop = useCallback((animated = false) => {
    requestAnimationFrame(() => formScrollRef.current?.scrollTo({ y: 0, animated }));
  }, []);

  const beginCameraPinch = useCallback(() => {
    pinchStartZoomRef.current = cameraZoomRef.current;
  }, []);

  const updateCameraPinch = useCallback((scale: number) => {
    setCameraZoom(clampCameraZoom(pinchStartZoomRef.current + (scale - 1) * CAMERA_ZOOM_PINCH_FACTOR));
  }, []);

  const pinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .onBegin(() => {
          runOnJS(beginCameraPinch)();
        })
        .onUpdate((event) => {
          runOnJS(updateCameraPinch)(event.scale);
        }),
    [beginCameraPinch, updateCameraPinch]
  );

  // CR-11: token that invalidates in-flight OCR when the draft is reset,
  // canceled, or a different draft is opened. Late extraction results must
  // not populate the new draft's fields. Declared before its first use.
  const photoOwner = useRef({});
  const draftGeneration = useRef(0);
  const photoExtractionsInFlight = useRef(0);
  const photoRetryInFlight = useRef(false);
  const saveInFlight = useRef(false);
  const bumpDraftGeneration = () => {
    draftGeneration.current += 1;
  };

  const resetForm = useCallback(() => {
    // CR-11: invalidate any in-flight OCR against this draft.
    bumpDraftGeneration();
    photoExtractionsInFlight.current = 0;
    photoRetryInFlight.current = false;
    releasePhotos(photoOwner.current);
    void requestPhotoCleanup();
    saveInFlight.current = false;
    setPhotos([]);
    setManualEntry(false);
    setPhotoProofs([]);
    setVerificationPhotoRemoved(false);
    setIdentityReviews([]);
    setUsePhotoLocation(false);
    photoCaptureLocations.current.clear();
    setPreparedEditingRequest(undefined);
    setMenuPhotos([]);
    setPhotoSourceTarget(undefined);
    setLocation(undefined);
    setLocationStatus("");
    setMapCameraTarget(undefined);
    setPlaceName("");
    setKeywordInput("");
    setKeywords([]);
    setCategories([]);
    setPhotoSuggestedCategories([]);
    setPhotoSuggestedKeywords([]);
    setPhoneNumbers([""]);
    setOpenTime("");
    setCloseTime("");
    setShowOpenPicker(false);
    setShowClosePicker(false);
    setCameraActive(false);
    setLocating(false);
    setFormScrollEnabled(true);
    setExtractingPhotoInfo(false);
    setRetryingPhotoInfo(false);
    setPhotoInfoStatus("");
    setFormStatus("");
    setSaving(false);
    setPreviewPhotoUri(undefined);
    setPhotoReview(undefined);
    setPhotoReviewSaving(false);
    setCameraCapturing(false);
    setCameraShots([]);
    setCameraShotPreviewOpen(false);
    setPendingPhotoReviews([]);
    setCameraZoom(0);
    setCameraTarget("place");
    setAiNamedPlace(false);
    scrollToTop(false);
  }, [scrollToTop]);

  useEffect(() => {
    const owner = photoOwner.current;
    return () => {
      draftGeneration.current += 1;
      releasePhotos(owner);
      void requestPhotoCleanup();
    };
  }, []);

  const getReturnTab = useCallback((): ReturnTabName => {
    return route.params?.returnTo ?? getPreviousReturnTab(navigation) ?? "MapTab";
  }, [navigation, route.params?.returnTo]);

  const finishAddFlow = useCallback(() => {
    const returnTab = getReturnTab();
    resetForm();
    navigation.setParams({ placeId: undefined, returnTo: undefined, pinnedLocation: undefined, manualRequest: undefined, verificationRequest: undefined });
    navigateToReturnTab(navigation, returnTab);
  }, [getReturnTab, navigation, resetForm]);

  useEffect(() => {
    if (editing) {
      const request = `${editing.id}:${route.params?.verificationRequest ?? "edit"}`;
      if (initializedEditingRequest.current === request) return;
      initializedEditingRequest.current = request;
      bumpDraftGeneration();
      photoExtractionsInFlight.current = 0;
      photoRetryInFlight.current = false;
      setExtractingPhotoInfo(false);
      setRetryingPhotoInfo(false);
      setPhotoInfoStatus("");
      for (const uri of [...editing.photos, ...(editing.menuPhotos ?? [])]) retainPhoto(photoOwner.current, uri);
      setPhotos(editing.photos);
      setManualEntry(editing.addedManually === true);
      setMenuPhotos(editing.menuPhotos ?? []);
      focusMapLocation(editing.location);
      setPlaceName(editing.name ?? "");
      setKeywords(editing.keywords);
      setCategories(editing.categories);
      setPhotoSuggestedCategories([]);
      setPhotoSuggestedKeywords([]);
      setPhoneNumbers(getPlacePhoneNumbers(editing).length ? getPlacePhoneNumbers(editing) : [""]);
      setOpenTime(editing.workingHours?.open ?? "");
      setCloseTime(editing.workingHours?.close ?? "");
      setAiNamedPlace(false);
      setPreparedEditingRequest(request);
      scrollToTop(false);
    } else if (route.params?.placeId) {
      resetForm();
    } else {
      initializedEditingRequest.current = undefined;
    }
  }, [editing, focusMapLocation, resetForm, route.params?.placeId, route.params?.verificationRequest, scrollToTop]);

  useEffect(() => {
    const request = route.params?.manualRequest;
    const pinnedLocation = route.params?.pinnedLocation;
    if (request === undefined || !pinnedLocation || request === handledManualRequest.current || editingPlaceId) return;
    handledManualRequest.current = request;
    resetForm();
    setManualEntry(true);
    focusMapLocation(pinnedLocation);
  }, [editingPlaceId, focusMapLocation, resetForm, route.params?.manualRequest, route.params?.pinnedLocation]);

  useFocusEffect(
    useCallback(() => {
      scrollToTop(false);
      if (editing || location || route.params?.pinnedLocation) {
        return undefined;
      }
      let canceled = false;
      setLocating(true);
      getCurrentLocation({
        preferFast: true,
        preferFresh: false,
        maxCacheAgeMs: 90_000,
        requiredAccuracy: 180,
        timeoutMs: 6_000,
      })
        .then((currentLocation) => {
          if (!canceled && currentLocation) {
            focusMapLocation(currentLocation);
          }
        })
        .finally(() => {
          if (!canceled) {
            setLocating(false);
          }
        });
      return () => {
        canceled = true;
      };
    }, [editing, focusMapLocation, location, route.params?.pinnedLocation, scrollToTop])
  );

  const startCamera = async (target: PhotoTarget = "place") => {
    if (getPhotoCount(target, photos, menuPhotos) >= 5) {
      return;
    }
    const generation = draftGeneration.current;
    const cameraPermission = permission?.granted ? permission : await requestPermission();
    if (cameraPermission.granted && generation === draftGeneration.current) {
      setCameraZoom(0);
      setCameraTarget(target);
      setCameraShots([]);
      setPendingPhotoReviews([]);
      setCameraActive(true);
    }
  };

  useEffect(() => {
    const request = route.params?.verificationRequest;
    if (!editing || !request || preparedEditingRequest !== `${editing.id}:${request}` || handledVerificationRequest.current === request) return;
    handledVerificationRequest.current = request;
    if (editing.needsPhotoVerification) void startCamera("place");
  });

  const applyPhotoDetails = (details: ExtractedPlacePhotoDetails) => {
    const extractedName = details.placeName;
    if (extractedName) {
      setPlaceName((current) => {
        if (current.trim()) return current;
        setAiNamedPlace(true);
        return extractedName;
      });
    }
    if (details.phoneNumbers?.length) {
      setPhoneNumbers((current) => mergePhoneNumberFields(current, details.phoneNumbers ?? []));
    }
    if (details.categories?.length) {
      const suggested = mergeTerms([], details.categories, true, canonicalTermPool);
      setPhotoSuggestedCategories((current) => mergeSuggestionTerms(current, suggested, categories, canonicalTermPool));
    }
    if (details.keywords?.length) {
      const suggested = mergeTerms([], details.keywords, false, canonicalTermPool);
      setPhotoSuggestedKeywords((current) => mergeSuggestionTerms(current, suggested, keywords, canonicalTermPool));
    }
    return Boolean(details.placeName || details.phoneNumbers?.length || details.categories?.length || details.keywords?.length);
  };

  const queuePhotoIdentity = (uri: string, details: ExtractedPlacePhotoDetails, generation: number) => {
    if (!attachedPhotos.current.includes(uri)) return;
    const currentIdentity = formIdentity.current;
    const captureLocation = photoCaptureLocations.current.get(uri);
    if (currentIdentity.manualEntry && !hasPlacePhotoEvidence(details)) {
      setPhotoInfoStatus(t("add.photoVerificationRejected"));
      return;
    }
    if (currentIdentity.manualEntry || (details.placeName && currentIdentity.name.trim() && !samePlaceName(currentIdentity.name, details.placeName))) {
      setIdentityReviews((current) => [...current.filter((review) => review.uri !== uri),
        { uri, details, captureLocation, generation, oldName: currentIdentity.name, oldLocation: currentIdentity.location }]);
      setPhotoInfoStatus(t("add.photoIdentityPending"));
    }
  };

  const resolvePhotoIdentity = (choice: "old" | "photo" | "manual") => {
    const review = identityReviews[0];
    if (!review) return;
    const name = choice === "old" ? review.oldName : choice === "photo" ? review.details.placeName ?? "" : manualPhotoName.trim();
    if (!name.trim()) return;
    if (review.generation === draftGeneration.current && attachedPhotos.current.includes(review.uri)) {
      const nextLocation = usePhotoLocation && review.captureLocation
        ? { ...review.captureLocation, address: review.details.address } : review.oldLocation;
      setPlaceName(name);
      if (nextLocation) focusMapLocation(nextLocation);
      if (hasPlacePhotoEvidence(review.details) && review.captureLocation) {
        const proof = { uri: review.uri, name, location: review.captureLocation };
        setPhotoProofs((current) => [...current.filter((item) => item.uri !== review.uri), proof]);
        setPhotoInfoStatus(t(isManualPhotoVerified([proof], [review.uri], name, nextLocation) ? "add.photoVerificationReady" : "add.photoVerificationLocation"));
      } else if (manualEntry) {
        setPhotoInfoStatus(t("add.photoVerificationLiveRequired"));
      }
    }
    setIdentityReviews((current) => current.slice(1));
    setUsePhotoLocation(false);
  };

  const dismissPhotoIdentity = () => {
    setIdentityReviews((current) => current.slice(1));
    setUsePhotoLocation(false);
    setPhotoInfoStatus(t("add.photoIdentityCancelled"));
  };

  const readPhotoDetails = async (uri: string) => {
    if (photoRetryInFlight.current) return;
    const generation = draftGeneration.current;
    const extractionOwner = {};
    retainPhoto(extractionOwner, uri);
    photoExtractionsInFlight.current += 1;
    setExtractingPhotoInfo(true);
    setPhotoInfoStatus(t("add.photoExtracting"));
    try {
      const details = await extractPlaceDetailsFromPhoto(uri, i18n.language);
      // CR-11: the extraction can outlive cancel/save/reset or land in a
      // different draft; only the owning generation may deliver results.
      if (draftGeneration.current !== generation || !attachedPhotos.current.includes(uri)) {
        return;
      }
      setPhotoInfoStatus(applyPhotoDetails(details) ? t("add.photoExtracted") : t("add.photoExtractFailed"));
      queuePhotoIdentity(uri, details, generation);
    } catch {
      if (draftGeneration.current === generation) {
        setPhotoInfoStatus(t("add.photoExtractFailed"));
      }
    } finally {
      releasePhotos(extractionOwner);
      void requestPhotoCleanup();
      if (draftGeneration.current === generation) {
        photoExtractionsInFlight.current -= 1;
        setExtractingPhotoInfo(photoExtractionsInFlight.current > 0);
      }
    }
  };

  const retryAllPhotoDetails = async () => {
    const allPhotos = Array.from(new Set([...photos, ...menuPhotos]));
    if (!allPhotos.length || photoExtractionsInFlight.current > 0 || photoRetryInFlight.current || saveInFlight.current) return;
    const generation = draftGeneration.current;
    const extractionOwner = {};
    allPhotos.forEach((uri) => retainPhoto(extractionOwner, uri));
    photoRetryInFlight.current = true;
    setRetryingPhotoInfo(true);
    setExtractingPhotoInfo(true);
    setPhotoInfoStatus(t("add.photosExtracting"));
    try {
      const details = await extractPlaceDetailsFromPhotos(allPhotos, i18n.language);
      if (draftGeneration.current !== generation) return;
      setPhotoInfoStatus(applyPhotoDetails(details) ? t("add.photoExtracted") : t("add.photosExtractFailed"));
      // A combined menu/gallery result cannot serve as proof for a live photo.
      // Recheck each candidate against its own accepted image and capture GPS.
      const nameConflict = details.placeName && formIdentity.current.name.trim() && !samePlaceName(formIdentity.current.name, details.placeName);
      for (const uri of photos.filter((photo, index) => photoCaptureLocations.current.has(photo) || (nameConflict && index === 0))) {
        const candidate = await extractPlaceDetailsFromPhoto(uri, i18n.language);
        if (draftGeneration.current !== generation) return;
        queuePhotoIdentity(uri, candidate, generation);
      }
      if (manualEntry && !photos.some((photo) => photoCaptureLocations.current.has(photo))) setPhotoInfoStatus(t("add.photoVerificationLiveRequired"));
    } catch {
      if (draftGeneration.current === generation) setPhotoInfoStatus(t("add.photosExtractFailed"));
    } finally {
      releasePhotos(extractionOwner);
      void requestPhotoCleanup();
      if (draftGeneration.current === generation) {
        photoRetryInFlight.current = false;
        setRetryingPhotoInfo(false);
        setExtractingPhotoInfo(false);
      }
    }
  };

  // Default `id` is only generated when the function is called (from onPress), not on every render.
  // eslint-disable-next-line react-hooks/purity
  const openPhotoReview = async (uri: string, target: PhotoTarget, id = `${Date.now()}-${Math.random().toString(36).slice(2)}`, live = false, captureLocation?: PlaceLocation) => {
    try {
      const normalizedUri = await normalizePhotoForReview(uri);
      setPhotoReview({ id, uri: normalizedUri, originalUri: uri, target, live, captureLocation, cropMode: "crop" });
    } catch {
      setPhotoReview({ id, uri, originalUri: uri, target, live, captureLocation, cropMode: "crop" });
    }
  };

  const captureForReview = async (target: PhotoTarget = cameraTarget) => {
    const remainingSlots = Math.max(0, 5 - getPhotoCount(target, photos, menuPhotos));
    if (cameraCapturing || remainingSlots <= 0 || cameraShots.length >= remainingSlots) {
      return;
    }
    setCameraCapturing(true);
    setFormStatus("");
    try {
      const generation = draftGeneration.current;
      const locationRequest = target === "place" ? getCurrentLocation({ preferFresh: true, requireAccurate: true, requiredAccuracy: 75, timeoutMs: 10000 }).catch(() => undefined) : Promise.resolve(undefined);
      const uri = await captureRaw();
      const captureLocation = await locationRequest;
      if (generation !== draftGeneration.current) return;
      if (!uri) {
        return;
      }
      setCameraShots((current) => [...current, { uri, target, live: true, captureLocation, id: `${Date.now()}-${current.length}` }].slice(0, remainingSlots));
    } finally {
      setCameraCapturing(false);
    }
  };

  const completeCameraCapture = async () => {
    if (!cameraShots.length || cameraCapturing) {
      return;
    }
    const [firstShot, ...remainingShots] = cameraShots;
    setPendingPhotoReviews(remainingShots);
    setCameraShots([]);
    setCameraShotPreviewOpen(false);
    setCameraActive(false);
    await openPhotoReview(firstShot.uri, firstShot.target, firstShot.id, firstShot.live, firstShot.captureLocation);
  };

  const removeCameraShot = async (id: string) => {
    const generation = draftGeneration.current;
    if (!await confirmDelete(t, t("add.photoTargetPlace")) || generation !== draftGeneration.current) return;
    setCameraShots((current) => {
      const next = current.filter((shot) => shot.id !== id);
      if (!next.length) {
        setCameraShotPreviewOpen(false);
      }
      return next;
    });
  };

  const switchReviewShot = async (id: string) => {
    if (!photoReview || photoReviewSaving || photoReview.id === id) {
      return;
    }
    const selected = pendingPhotoReviews.find((shot) => shot.id === id);
    if (!selected) {
      return;
    }
    const currentShot: CameraShot = { id: photoReview.id, uri: photoReview.originalUri, target: photoReview.target, live: photoReview.live, captureLocation: photoReview.captureLocation };
    setPendingPhotoReviews((current) => [currentShot, ...current.filter((shot) => shot.id !== id)]);
    await openPhotoReview(selected.uri, selected.target, selected.id, selected.live, selected.captureLocation);
  };

  const deleteReviewShot = async (id: string) => {
    const generation = draftGeneration.current;
    if (!await confirmDelete(t, t("add.photoTargetPlace")) || generation !== draftGeneration.current) return;
    if (photoReviewSaving) {
      return;
    }
    if (photoReview?.id === id) {
      const nextShot = pendingPhotoReviews[0];
      setPendingPhotoReviews((current) => current.slice(1));
      if (nextShot) {
        await openPhotoReview(nextShot.uri, nextShot.target, nextShot.id, nextShot.live, nextShot.captureLocation);
      } else {
        setPhotoReview(undefined);
      }
      return;
    }
    setPendingPhotoReviews((current) => current.filter((shot) => shot.id !== id));
  };

  const useFullPhotoPreview = () => {
    setCropSelection({ x: 0, y: 0, width: 1, height: 1 });
    setPhotoReview((current) => (current ? { ...current, uri: current.originalUri, crop: undefined, cropMode: "review" } : current));
  };

  const applyCropPreview = async () => {
    if (!photoReview || photoReviewSaving) {
      return;
    }
    setPhotoReviewSaving(true);
    try {
      const crop = await getSelectedPhotoCrop(photoReview.originalUri, cropSelection);
      if (!crop) {
        return;
      }
      const croppedUri = await cropPhotoToCache(photoReview.originalUri, crop);
      setPhotoReview((current) => (current ? { ...current, uri: croppedUri, crop, cropMode: "review" } : current));
    } catch {
      setFormStatus(t("backup.error"));
    } finally {
      setPhotoReviewSaving(false);
    }
  };

  const saveReviewedPhoto = async () => {
    if (!photoReview || photoReviewSaving) {
      return;
    }
    const { target } = photoReview;
    if (target === "place" && !photoReview.live && reserveVerificationSlot && photos.length >= 4) {
      setFormStatus(t("add.verificationPhotoSlot"));
      setPhotoReview(undefined);
      return;
    }
    const nextQueuedShot = pendingPhotoReviews[0];
    if (getPhotoCount(target, photos, menuPhotos) >= 5) {
      setPhotoReview(undefined);
      setPendingPhotoReviews((current) => current.slice(1));
      if (nextQueuedShot) {
        await openPhotoReview(nextQueuedShot.uri, nextQueuedShot.target, nextQueuedShot.id, nextQueuedShot.live, nextQueuedShot.captureLocation);
      }
      return;
    }
    const photoGeneration = draftGeneration.current;
    setPhotoReviewSaving(true);
    const shouldAttachCurrentLocation = target === "place" && !location;
    const locationPromise = shouldAttachCurrentLocation
      ? getCurrentLocation({ preferFast: true }).catch(() => undefined)
      : Promise.resolve(undefined);
    if (shouldAttachCurrentLocation) {
      setLocating(true);
    }
    let storedUri: string | undefined;
    try {
      storedUri = await compressAndStorePhoto(photoReview.originalUri, photoReview.crop, {
        owner: photoOwner.current,
        maxWidth: 2400,
        quality: 0.94,
        maxBytes: 3000 * 1024,
      });
    } catch {
      setFormStatus(t("backup.error"));
    }
    if (!storedUri) {
      if (shouldAttachCurrentLocation) {
        setLocating(false);
      }
      setPhotoReviewSaving(false);
      return;
    }
    if (photoGeneration !== draftGeneration.current) {
      releasePhoto(photoOwner.current, storedUri);
      void requestPhotoCleanup();
      return;
    }
    if (target === "menu") {
      setMenuPhotos((current) => [...current, storedUri].slice(0, 5));
    } else {
      setPhotos((current) => [...current, storedUri].slice(0, 5));
      if (photoReview.live && photoReview.captureLocation) photoCaptureLocations.current.set(storedUri, photoReview.captureLocation);
    }
    if (photoGeneration !== draftGeneration.current) return;
    setPhotoReview(undefined);
    if (nextQueuedShot) {
      setPendingPhotoReviews((current) => current.slice(1));
    }
    setPhotoReviewSaving(false);
    void locationPromise
      .then((photoLocation) => {
        if (photoLocation && photoGeneration === draftGeneration.current) {
          setLocation((current) => current ?? photoLocation);
        }
      })
      .finally(() => {
        if (shouldAttachCurrentLocation) {
          setLocating(false);
        }
      });
    if (target === "place") {
      void readPhotoDetails(storedUri);
    }
    if (nextQueuedShot) {
      void openPhotoReview(nextQueuedShot.uri, nextQueuedShot.target, nextQueuedShot.id, nextQueuedShot.live, nextQueuedShot.captureLocation);
    }
  };

  useEffect(() => {
    centerActionRef.current = () => {
      if (cameraActive) {
        void captureForReview(cameraTarget);
        return;
      }
      void startCamera("place");
    };
  });

  useFocusEffect(
    useCallback(() => {
      setCenterAction({
        icon: "camera",
        labelKey: "add.capture",
        onPress: () => centerActionRef.current(),
      });
      return clearCenterAction;
    }, [clearCenterAction, setCenterAction])
  );

  const removePhoto = async (uri: string, target: PhotoTarget = "place") => {
    const generation = draftGeneration.current;
    if (!await confirmDelete(t, t(target === "place" ? "add.photoTargetPlace" : "add.photoTargetMenu")) || generation !== draftGeneration.current) return;
    releasePhoto(photoOwner.current, uri);
    void requestPhotoCleanup();
    if (target === "menu") {
      setMenuPhotos((current) => current.filter((photo) => photo !== uri));
      return;
    }
    setPhotos((current) => current.filter((photo) => photo !== uri));
    if (manualEntry && editing?.photos.includes(uri)) setVerificationPhotoRemoved(true);
    attachedPhotos.current = attachedPhotos.current.filter((photo) => photo !== uri);
    photoCaptureLocations.current.delete(uri);
    setPhotoProofs((current) => current.filter((proof) => proof.uri !== uri));
    setIdentityReviews((current) => current.filter((review) => review.uri !== uri));
  };

  const locateMe = async () => {
    const generation = draftGeneration.current;
    setLocationStatus("");
    setLocating(true);
    try {
      const currentLocation = await getCurrentLocation({
        preferFast: false,
        preferFresh: true,
        maxCacheAgeMs: 15_000,
        requiredAccuracy: 75,
        timeoutMs: 10_000,
      });
      if (generation !== draftGeneration.current) {
        return;
      }
      if (currentLocation) {
        focusMapLocation(currentLocation);
      } else {
        setLocationStatus(t("add.locationUnavailable"));
      }
    } catch {
      if (generation === draftGeneration.current) {
        setLocationStatus(t("add.locationUnavailable"));
      }
    } finally {
      if (generation === draftGeneration.current) {
        setLocating(false);
      }
    }
  };

  const closeAddFlow = useCallback(() => {
    resetForm();
    navigation.setParams({ placeId: undefined, returnTo: undefined });
    const parentNavigation = navigation.getParent();
    if (parentNavigation?.canGoBack()) {
      parentNavigation.goBack();
      return;
    }
    if (navigation.canGoBack()) {
      navigation.goBack();
      return;
    }
    navigateToReturnTab(navigation, getReturnTab());
  }, [getReturnTab, navigation, resetForm]);

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        if (previewPhotoUri) {
          setPreviewPhotoUri(undefined);
          return true;
        }
        if (photoReview) {
          setPhotoReview(undefined);
          return true;
        }
        if (showOpenPicker) {
          setShowOpenPicker(false);
          return true;
        }
        if (showClosePicker) {
          setShowClosePicker(false);
          return true;
        }
        if (cameraActive) {
          setCameraActive(false);
          return true;
        }
        if (saveInFlight.current || saving) {
          return true;
        }
        closeAddFlow();
        return true;
      });
      return () => subscription.remove();
    }, [cameraActive, closeAddFlow, photoReview, previewPhotoUri, saving, showClosePicker, showOpenPicker, setPhotoReview])
  );

  const cancel = closeAddFlow;

  const addKeyword = (value: string, category = false) => {
    const clean = getCanonicalCategory(value, canonicalTermPool);
    if (!clean) {
      return;
    }
    if (category) {
      addManagedCategory(clean);
      setCategories((current) => Array.from(new Set([...current, clean])));
    } else {
      addManagedTag(clean);
      setKeywords((current) => Array.from(new Set([...current, clean])));
    }
    setPhotoSuggestedCategories((current) => current.filter((suggestion) => !sameTerm(suggestion, clean)));
    setPhotoSuggestedKeywords((current) => current.filter((suggestion) => !sameTerm(suggestion, clean)));
    setKeywordInput("");
  };

  const removeCategory = async (value: string) => {
    const generation = draftGeneration.current;
    if (!await confirmDelete(t, value) || generation !== draftGeneration.current) return;
    setCategories((current) => current.filter((category) => category !== value));
  };

  const removeKeyword = async (value: string) => {
    const generation = draftGeneration.current;
    if (!await confirmDelete(t, value) || generation !== draftGeneration.current) return;
    setKeywords((current) => current.filter((keyword) => keyword !== value));
  };

  const setPhoneNumberAt = (index: number, value: string) => {
    setPhoneNumbers((current) => current.map((phone, currentIndex) => (currentIndex === index ? value : phone)));
  };

  const addPhoneField = () => {
    setPhoneNumbers((current) => (current.length >= 8 ? current : [...current, ""]));
  };

  const removePhoneField = async (index: number) => {
    const generation = draftGeneration.current;
    if (!await confirmDelete(t, phoneNumbers[index] || t("add.removePhone")) || generation !== draftGeneration.current) return;
    setPhoneNumbers((current) => {
      const next = current.filter((_, currentIndex) => currentIndex !== index);
      return next.length ? next : [""];
    });
  };

  const deleteEditingPlace = async () => {
    if (!editing) {
      return;
    }
    const generation = draftGeneration.current;
    if (!await confirmDelete(t, editing.name || t("appName")) || generation !== draftGeneration.current) return;
    // CR-04: await the durable delete; on failure stay on the edit screen
    // with the place intact and a retryable error instead of navigating away.
    try {
      await deletePlace(editing.id);
    } catch {
      setFormStatus(t("add.saveFailed"));
      return;
    }
    refreshLinks();
    finishAddFlow();
  };

  const save = async () => {
    Keyboard.dismiss();
    if (saving || saveInFlight.current || photoExtractionsInFlight.current > 0 || photoRetryInFlight.current || identityReviews.length > 0) {
      return;
    }
    // A place is filed by its category: the Directory, search and the
    // proximity alerts all key off it, so require one before saving. A term
    // still sitting in the input counts, matching what the save would store.
    const missingField = getMissingPlaceField({
      photoCount: photos.length,
      hasLocation: Boolean(location),
      categoryCount: categories.length + (keywordInput.trim() ? 1 : 0),
      manualEntry,
      name: placeName,
    });
    if (missingField) {
      setFormStatus(t(missingField));
      return;
    }
    if (!location) {
      // Unreachable through the gate above; keeps the narrowing the draft
      // value needs (a boolean check does not narrow the state itself).
      return;
    }
    saveInFlight.current = true;
    const generation = draftGeneration.current;
    const dataGeneration = getDataGeneration();
    setSaving(true);
    setFormStatus("");
    try {
      const locationWithCountry = await withSaveTimeout(enrichLocationCountry(location), 1800, location);
      if (generation !== draftGeneration.current || !isDataGenerationCurrent(dataGeneration)) return;
      const pendingCategory = keywordInput.trim() ? getCanonicalCategory(keywordInput, canonicalTermPool) : "";
      const payloadCategories = mergeTerms(categories, pendingCategory ? [pendingCategory] : [], true, canonicalTermPool);
      const payloadKeywords = mergeTerms(keywords, [], false, canonicalTermPool);

      payloadCategories.forEach(addManagedCategory);
      payloadKeywords.forEach(addManagedTag);
      const payloadPhoneNumbers = normalizePhoneNumbers(phoneNumbers);
      const existingVerificationIntact = editing?.needsPhotoVerification === false && !verificationPhotoRemoved &&
        photos.some((uri) => editing.photos.includes(uri)) && samePlaceName(editing.name ?? "", placeName) &&
        distanceMeters(editing.location, location) <= 100;
      const payload = {
        name: placeName.trim() || undefined,
        addedManually: manualEntry,
        needsPhotoVerification: manualEntry && !existingVerificationIntact && !isManualPhotoVerified(photoProofs, photos, placeName, location),
        photos,
        menuPhotos,
        location: locationWithCountry,
        keywords: payloadKeywords,
        categories: payloadCategories,
        phoneNumber: payloadPhoneNumbers[0],
        phoneNumbers: payloadPhoneNumbers,
        workingHours: openTime.trim() || closeTime.trim() ? { open: openTime.trim(), close: closeTime.trim() } : undefined,
        personalRating: editing?.personalRating ?? 0,
        personalNote: editing?.personalNote ?? "",
        publicNote: editing?.publicNote ?? "",
      };
      // CR-04: await the durable write before declaring success. On
      // failure the draft stays on screen with a retryable error instead of
      // the old behavior of showing "saved" before persistence completed.
      if (editing) {
        await updatePlace(editing.id, payload);
        if (editing.needsPhotoVerification && !payload.needsPhotoVerification) void dismissManualPlaceVerification(editing.id).catch(() => undefined);
      } else {
        await addPlace(payload);
      }
      if (generation !== draftGeneration.current || !isDataGenerationCurrent(dataGeneration)) return;
      void translateTermsAndCache(uniqueTerms([...payloadCategories, ...payloadKeywords]));
      void refreshLinks().catch(() => undefined);
      showMessage(t("add.saved"));
      finishAddFlow();
    } catch {
      setSaving(false);
      setFormStatus(t("add.saveFailed"));
    } finally {
      if (generation === draftGeneration.current) {
        saveInFlight.current = false;
        setSaving(false);
      }
    }
  };

  const isRtl = i18n.language === "ar";
  const screenTitle = isRtl ? (editing ? "تعديل المكان" : "إضافة مكان") : editing ? "Edit place" : "Add place";
  const screenSubtitle = isRtl ? "موقع، صور، تفاصيل." : "Pin, photos, details.";

  if (cameraActive) {
    return (
      <View style={styles.cameraScreen}>
        <SafeAreaView pointerEvents="box-none" style={[styles.cameraTopBar, { paddingHorizontal: spacing.md, paddingBottom: spacing.xs }]}>
          <IconButton
            accessibilityLabel={t("common.cancel")}
            hitSlop={8}
            onPress={() => {
              setCameraShots([]);
              setCameraActive(false);
            }}
            icon={<X size={24} />}
            tone="ghost"
            size={44}
            radius={22}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(`add.flash.${cameraFlash}`)}
            onPress={() => setCameraFlash((current) => (current === "auto" ? "on" : current === "on" ? "off" : "auto"))}
            style={styles.cameraFlashButton}
          >
            {cameraFlash === "off" ? <ZapOff size={20} color="#FFFFFF" /> : <Zap size={20} color="#FFFFFF" />}
            <Text style={styles.cameraFlashLabel}>{t(`add.flash.${cameraFlash}`)}</Text>
          </Pressable>
        </SafeAreaView>
        <View style={styles.cameraViewport}>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            animateShutter={false}
            facing="back"
            flash={cameraFlash}
            mute
            zoom={cameraZoom}
          />
          <GestureDetector gesture={pinchGesture}>
            <View collapsable={false} style={styles.cameraTouchLayer} />
          </GestureDetector>
        </View>
        <SafeAreaView
          style={[styles.cameraBottomTray, { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md }]}
        >
          <Text style={styles.cameraZoomReadout}>{Math.round(cameraZoom * 100)}%</Text>
          <View style={[styles.cameraZoomPresetRow, { gap: spacing.xs }]}>
            {CAMERA_ZOOM_PRESETS.map((preset) => {
              const selected = Math.abs(cameraZoom - preset) < 0.015;
              const zoomPalette = getButtonPalette(selected ? "primary" : "ghost", mode);
              return (
                <Pressable
                  key={preset}
                  accessibilityRole="button"
                  accessibilityLabel={`${Math.round(preset * 100)}%`}
                  accessibilityState={{ selected }}
                  onPress={() => setCameraZoom(clampCameraZoom(preset))}
                  style={({ pressed }) => [
                    styles.cameraZoomPreset,
                    elevation3d.resting,
                    {
                      borderColor: zoomPalette.border,
                      borderWidth: selected ? 2 : 1,
                      opacity: pressed ? 0.74 : selected ? 1 : 0.72,
                      shadowColor: zoomPalette.glow,
                      shadowOpacity: pressed ? 0.08 : elevation3d.resting.shadowOpacity,
                      shadowRadius: pressed ? 5 : elevation3d.resting.shadowRadius,
                      elevation: pressed ? elevation3d.pressed.elevation : elevation3d.resting.elevation,
                      transform: [{ translateY: pressed ? 2 : 0 }, { scale: pressed ? 0.96 : 1 }],
                    },
                  ]}
                >
                  <LinearGradient
                    pointerEvents="none"
                    colors={zoomPalette.gradient}
                    start={{ x: 0.2, y: 0 }}
                    end={{ x: 0.8, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Text
                    style={{
                      color: zoomPalette.text,
                      fontFamily: selected ? font.bold : font.medium,
                      fontSize: typography.size.xs,
                      zIndex: 1,
                    }}
                  >
                    {Math.round(preset * 100)}%
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.cameraActionRow}>
            <View style={styles.cameraSideSlot}>
              {cameraShots.length ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("add.reviewPhoto")}
                  onPress={() => setCameraShotPreviewOpen(true)}
                  style={styles.cameraThumbnailShell}
                >
                  <Image source={{ uri: cameraShots[cameraShots.length - 1].uri }} style={styles.cameraThumbnail} />
                  <View style={styles.cameraShotCount}>
                    <Text style={styles.cameraShotCountText}>{cameraShots.length}</Text>
                  </View>
                </Pressable>
              ) : null}
            </View>
            <IconButton
              accessibilityLabel={t("add.capture")}
              disabled={cameraCapturing}
              onPress={() => void captureForReview(cameraTarget)}
              icon={cameraCapturing ? <ActivityIndicator /> : <ImagePlus size={30} strokeWidth={2.6} />}
              size={78}
              radius={39}
            />
            <View style={styles.cameraSideSlot}>
              <IconButton
                accessibilityLabel={t("common.done")}
                disabled={!cameraShots.length || cameraCapturing}
                onPress={() => void completeCameraCapture()}
                icon={<Check size={28} strokeWidth={3} />}
                tone="success"
                size={56}
                radius={28}
              />
            </View>
          </View>
        </SafeAreaView>
        <Modal visible={cameraShotPreviewOpen} transparent animationType="fade" onRequestClose={() => setCameraShotPreviewOpen(false)}>
          <View style={styles.cameraShotPreviewOverlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setCameraShotPreviewOpen(false)} />
            <View style={styles.cameraShotPreviewPanel}>
              <View style={styles.cameraShotPreviewHeader}>
                <Text style={styles.cameraShotPreviewTitle}>{t("add.reviewPhoto")}</Text>
                <IconButton
                  accessibilityLabel={t("common.cancel")}
                  onPress={() => setCameraShotPreviewOpen(false)}
                  icon={<X size={22} />}
                  tone="ghost"
                  size={42}
                  radius={21}
                />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cameraShotPreviewStrip}>
                {cameraShots.map((shot, index) => (
                  <View key={shot.id} style={styles.cameraShotPreviewItem}>
                    <Image source={{ uri: shot.uri }} style={styles.cameraShotPreviewImage} />
                    <Text style={styles.cameraShotPreviewIndex}>{index + 1}</Text>
                    <IconButton
                      accessibilityLabel={t("add.deletePhoto")}
                      hitSlop={8}
                      onPress={() => removeCameraShot(shot.id)}
                      icon={<Trash2 size={17} />}
                      tone="danger"
                      size={32}
                      radius={16}
                      style={styles.cameraShotPreviewDelete}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
          </View>
          <ConfirmationDialog active={cameraShotPreviewOpen} />
        </Modal>
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[styles.premiumHeader, { paddingHorizontal: spacing.md, paddingTop: spacing.sm, backgroundColor: colors.background }]}>
        <View style={[styles.headerMainRow, { flexDirection: isRtl ? "row-reverse" : "row" }]}>
          <View style={[styles.headerCopy, { alignItems: isRtl ? "flex-end" : "flex-start" }]}>
            <Text
              style={{
                color: colors.text,
                fontFamily: font.bold,
                fontSize: typography.size.lg,
                textAlign: isRtl ? "right" : "left",
              }}
            >
              {screenTitle}
            </Text>
            <Text
              style={{
                color: colors.textMuted,
                fontFamily: font.regular,
                fontSize: typography.size.xs,
                lineHeight: 18,
                textAlign: isRtl ? "right" : "left",
              }}
            >
              {screenSubtitle}
            </Text>
          </View>
          <View style={[styles.headerTools, { flexDirection: isRtl ? "row-reverse" : "row" }]}>
            <View
              accessible
              accessibilityLabel={`${t("add.location")}: ${location ? "complete" : "incomplete"}. ${t("add.placeName")}: ${placeName.trim() ? "complete" : "incomplete"}. ${t("categories.title")}: ${categories.length ? "complete" : "incomplete"}.`}
              style={[
                styles.statusIndicator,
                {
                  backgroundColor: colors.surfaceGlassStrong,
                  borderColor: colors.borderStrong,
                  borderRadius: radius.md,
                },
              ]}
            >
              <View style={[styles.statusIconCell, { backgroundColor: location ? colors.success : colors.backgroundTint }]}>
                <MapPin size={17} color={location ? "#FFFFFF" : colors.textMuted} />
              </View>
              <View style={[styles.statusDivider, { backgroundColor: colors.borderStrong }]} />
              <View style={[styles.statusIconCell, { backgroundColor: placeName.trim() ? colors.success : colors.backgroundTint }]}>
                <Type size={17} color={placeName.trim() ? "#FFFFFF" : colors.textMuted} />
              </View>
              <View style={[styles.statusDivider, { backgroundColor: colors.borderStrong }]} />
              <View style={[styles.statusIconCell, { backgroundColor: categories.length ? colors.success : colors.backgroundTint }]}>
                <Tags size={17} color={categories.length ? "#FFFFFF" : colors.textMuted} />
              </View>
            </View>
            <IconButton
              accessibilityLabel={t("common.cancel")}
              hitSlop={8}
              onPress={cancel}
              icon={<X size={18} />}
              tone="ghost"
              size={36}
              radius={18}
            />
          </View>
        </View>
      </View>
      <ScrollView
        ref={formScrollRef}
        contentContainerStyle={[styles.form, { paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.sm }]}
        nestedScrollEnabled
        scrollEnabled={formScrollEnabled}
        keyboardShouldPersistTaps="always"
      >
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: colors.surfaceGlass,
              borderColor: colors.border,
              borderRadius: radius.lg,
              padding: spacing.md,
              gap: spacing.sm,
              shadowColor: colors.shadow,
            },
            elevation.soft,
          ]}
        >
          <View style={[styles.sectionTitleRow, { gap: spacing.sm }]}>
            <MapPin size={19} color={colors.primary} />
            <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md, flex: 1 }}>
              {t("add.placeAndLocation")}
            </Text>
          </View>
          <InputField
            value={placeName}
            onChangeText={(value) => {
              setPlaceName(value);
              setAiNamedPlace(false);
            }}
            placeholder={t(manualEntry ? "add.placeName" : "add.placeNameOptional")}
            wrapperStyle={styles.compactField}
            style={styles.compactFieldInput}
          />
          {manualEntry ? (
            <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs, textAlign: isRtl ? "right" : "left" }}>{t("add.manualHint")}</Text>
          ) : null}
          <View
            style={[
              styles.miniMap,
              { borderRadius: radius.lg, borderColor: colors.borderStrong, shadowColor: colors.shadow },
              elevation.soft,
            ]}
          >
            <LocalScoutMap
              center={location}
              cameraCenter={mapCameraTarget?.location}
              cameraRequest={mapCameraTarget?.request}
              mini
              onGestureEnd={() => setFormScrollEnabled(true)}
              onGestureStart={() => setFormScrollEnabled(false)}
              onLocationChange={setLocation}
              styleId="osm"
              zoom={16.9}
            />
            <IconButton
              accessibilityLabel={t("home.locateMe")}
              disabled={locating}
              hitSlop={8}
              onPress={locateMe}
              icon={locating ? <ActivityIndicator /> : <LocateFixed size={20} />}
              size={48}
              radius={24}
              style={styles.locateButton}
            />
          </View>
          <Text
            style={{
              color: colors.textMuted,
              fontFamily: font.regular,
              fontSize: typography.size.xs,
              lineHeight: 18,
              textAlign: isRtl ? "right" : "left",
            }}
          >
            {t("add.locationHint")}
          </Text>
          {locationStatus ? (
            <Text style={{ color: colors.warning, fontFamily: font.medium, fontSize: typography.size.xs, textAlign: isRtl ? "right" : "left" }}>
              {locationStatus}
            </Text>
          ) : null}
        </View>
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: colors.surfaceGlass,
              borderColor: colors.border,
              borderRadius: radius.lg,
              padding: spacing.md,
              gap: spacing.sm,
              shadowColor: colors.shadow,
            },
            elevation.soft,
          ]}
        >
          <View style={[styles.sectionTitleRow, { gap: spacing.sm }]}>
            <ImagePlus size={19} color={colors.primary} />
            <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md, flex: 1 }}>
              {t("add.addPhoto")}
            </Text>
            <Button
              title={t("add.retryAllPhotos")}
              onPress={() => void retryAllPhotoDetails()}
              variant="quiet"
              icon={<RefreshCw size={14} />}
              loading={retryingPhotoInfo}
              disabled={!photos.length && !menuPhotos.length || saving || photoReviewSaving || extractingPhotoInfo && !retryingPhotoInfo}
              style={styles.photoRetryButton}
              compact
            />
          </View>
          <View style={[styles.photoTargetActions, { gap: spacing.sm }]}>
            <Button
              title={t("add.photoTargetPlace")}
              onPress={() => setPhotoSourceTarget("place")}
              variant="primary"
              icon={<ImagePlus size={18} color={colors.primary} />}
              style={{ flex: 1 }}
              compact
            />
            <Button
              title={t("add.photoTargetMenu")}
              onPress={() => setPhotoSourceTarget("menu")}
              variant="quiet"
              icon={<FileText size={18} color={colors.primary} />}
              style={{ flex: 1 }}
              compact
            />
          </View>
          <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs }}>{t("add.photoLimit")}</Text>
          {photos.length > 0 ? (
            <View style={[styles.photoRow, { gap: spacing.sm }]}>
              <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.xs, textAlign: isRtl ? "right" : "left" }}>
                {t("add.photoTargetPlace")}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.photoStripScroll}
                contentContainerStyle={[styles.photoStrip, { gap: spacing.sm }]}
              >
                {photos.map((uri) => (
                  <View key={uri} style={styles.photoWrapper}>
                    <Pressable accessibilityRole="imagebutton" onPress={() => setPreviewPhotoUri(uri)}>
                      <Image source={{ uri }} style={[styles.photo, { borderRadius: radius.md }]} />
                    </Pressable>
                    <IconButton
                      accessibilityLabel={t("add.deletePhoto")}
                      hitSlop={8}
                      onPress={() => removePhoto(uri)}
                      icon={<Trash2 size={16} />}
                      tone="danger"
                      size={34}
                      radius={17}
                      style={styles.deletePhotoButton}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : null}
          {menuPhotos.length > 0 ? (
            <View style={[styles.photoRow, { gap: spacing.sm }]}>
              <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.xs, textAlign: isRtl ? "right" : "left" }}>
                {t("add.photoTargetMenu")}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.photoStripScroll}
                contentContainerStyle={[styles.photoStrip, { gap: spacing.sm }]}
              >
                {menuPhotos.map((uri) => (
                  <View key={uri} style={styles.menuPhotoWrapper}>
                    <Pressable accessibilityRole="imagebutton" onPress={() => setPreviewPhotoUri(uri)}>
                      <Image source={{ uri }} style={[styles.menuPhoto, { borderRadius: radius.md }]} />
                    </Pressable>
                    <IconButton
                      accessibilityLabel={t("add.deleteMenuPhoto")}
                      hitSlop={8}
                      onPress={() => removePhoto(uri, "menu")}
                      icon={<Trash2 size={16} />}
                      tone="danger"
                      size={34}
                      radius={17}
                      style={styles.deletePhotoButton}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : null}
          {extractingPhotoInfo || photoInfoStatus ? (
            <View style={[styles.statusRow, { gap: spacing.sm }]}>
              {extractingPhotoInfo ? <ActivityIndicator size="small" color={colors.primary} /> : null}
              <Text
                style={{
                  color: extractingPhotoInfo ? colors.textMuted : photoInfoStatus === t("add.photoExtracted") ? colors.success : colors.warning,
                  fontFamily: font.medium,
                  fontSize: typography.size.xs,
                  flex: 1,
                  textAlign: isRtl ? "right" : "left",
                }}
              >
                {photoInfoStatus}
              </Text>
            </View>
          ) : null}
        </View>
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: colors.surfaceGlass,
              borderColor: colors.border,
              borderRadius: radius.lg,
              padding: spacing.md,
              gap: spacing.sm,
              shadowColor: colors.shadow,
            },
            elevation.soft,
          ]}
        >
          <View style={[styles.sectionTitleRow, { gap: spacing.sm }]}>
            <Tags size={19} color={colors.primary} />
            <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md, flex: 1 }}>
              {t("categories.title")}
            </Text>
            {categories.length === 0 ? (
              <Text
                accessibilityLabel={t("add.categoryRequired")}
                testID="categoryRequiredMarker"
                style={{ color: colors.danger, fontFamily: font.semiBold, fontSize: typography.size.md }}
              >
                *
              </Text>
            ) : null}
            {categories.length + keywords.length > 0 ? (
              <Text style={{ color: colors.textMuted, fontFamily: font.medium, fontSize: typography.size.xs }}>
                {categories.length + keywords.length}
              </Text>
            ) : null}
          </View>
          <InputField
            value={keywordInput}
            onChangeText={setKeywordInput}
            placeholder={t("add.keywordPlaceholder")}
            wrapperStyle={styles.compactField}
            style={styles.compactFieldInput}
          />
          {suggestions.length || keywordInput.trim() ? (
            <View style={[styles.chips, { gap: spacing.sm }]}>
              {suggestions.map((suggestion) => (
                <KeywordChip
                  key={suggestion.value}
                  label={getCategoryDisplayLabel(suggestion.value, i18n.language)}
                  tone="category"
                  onPress={() => addKeyword(suggestion.value, true)}
                />
              ))}
              {keywordInput.trim() ? (
                <>
                  <KeywordChip label={t("add.customKeyword")} tone="category" onPress={() => addKeyword(keywordInput, true)} />
                  <KeywordChip label={t("add.customTag")} tone="tag" onPress={() => addKeyword(keywordInput, false)} />
                </>
              ) : null}
            </View>
          ) : null}
          {visiblePhotoSuggestedCategories.length || visiblePhotoSuggestedKeywords.length ? (
            <View style={[styles.suggestionGroup, { gap: spacing.sm }]}>
              <Text
                style={{
                  color: colors.textMuted,
                  fontFamily: font.medium,
                  fontSize: typography.size.xs,
                  textAlign: isRtl ? "right" : "left",
                }}
              >
                {t("add.suggestedFromPhoto")}
              </Text>
              <View style={[styles.chips, { gap: spacing.sm }]}>
                {visiblePhotoSuggestedCategories.map((category) => (
                  <KeywordChip
                    key={`suggested-category-${category}`}
                    label={getCategoryDisplayLabel(category, i18n.language)}
                    tone="category"
                    onPress={() => addKeyword(category, true)}
                  />
                ))}
                {visiblePhotoSuggestedKeywords.map((keyword) => (
                  <KeywordChip
                    key={`suggested-keyword-${keyword}`}
                    label={getCategoryDisplayLabel(keyword, i18n.language)}
                    tone="tag"
                    onPress={() => addKeyword(keyword, false)}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {categories.length || keywords.length ? (
            <View style={[styles.chips, { gap: spacing.sm }]}>
              {categories.map((category) => (
                <KeywordChip
                  key={`category-${category}`}
                  label={getCategoryDisplayLabel(category, i18n.language)}
                  selected
                  tone="category"
                  onPress={() => removeCategory(category)}
                />
              ))}
              {keywords.map((keyword) => (
                <KeywordChip
                  key={`keyword-${keyword}`}
                  label={getCategoryDisplayLabel(keyword, i18n.language)}
                  selected
                  tone="tag"
                  onPress={() => removeKeyword(keyword)}
                />
              ))}
            </View>
          ) : null}
        </View>
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: colors.surfaceGlass,
              borderColor: colors.border,
              borderRadius: radius.lg,
              padding: spacing.md,
              gap: spacing.md,
              shadowColor: colors.shadow,
            },
            elevation.soft,
          ]}
        >
          <View style={[styles.sectionTitleRow, { gap: spacing.sm }]}>
            <Phone size={19} color={colors.primary} />
            <View style={styles.sectionHeadingCopy}>
              <Text style={{ color: colors.text, fontFamily: font.semiBold, fontSize: typography.size.md }}>{t("add.contactHours")}</Text>
              <Text
                style={{
                  color: colors.textMuted,
                  fontFamily: font.regular,
                  fontSize: typography.size.xs,
                  textAlign: isRtl ? "right" : "left",
                }}
              >
                {t("add.contactHoursHint")}
              </Text>
            </View>
          </View>
          <View style={[styles.detailGroup, { gap: spacing.sm }]}>
            <View style={[styles.phoneFields, { gap: spacing.sm }]}>
              {phoneNumbers.map((phone, index) => (
                <InputField
                  key={index}
                  value={phone}
                  onChangeText={(value) => setPhoneNumberAt(index, value)}
                  placeholder={t("add.phoneOptional")}
                  keyboardType="phone-pad"
                  wrapperStyle={styles.compactField}
                  style={styles.compactFieldInput}
                  right={
                    phoneNumbers.length > 1 || phone.trim() ? (
                      <IconButton
                        accessibilityLabel={t("add.removePhone")}
                        hitSlop={8}
                        onPress={() => removePhoneField(index)}
                        icon={<Trash2 size={16} />}
                        tone="danger"
                        size={28}
                        radius={10}
                        style={styles.fieldDeleteButton}
                      />
                    ) : null
                  }
                />
              ))}
              <Button
                title={t("add.addPhone")}
                onPress={addPhoneField}
                variant="quiet"
                icon={<Plus size={18} color={colors.primary} />}
                style={styles.contactAddButton}
                compact
              />
            </View>
          </View>
          <View style={[styles.detailDivider, { backgroundColor: colors.separator }]} />
          <View style={[styles.detailGroup, { gap: spacing.sm }]}>
            <View style={[styles.timeRow, { gap: spacing.sm }]}>
              <Button
                title={openTime || t("add.openTimeOptional")}
                onPress={() => setShowOpenPicker(true)}
                variant="quiet"
                style={styles.timeButton}
                compact
              />
              <Button
                title={closeTime || t("add.closeTimeOptional")}
                onPress={() => setShowClosePicker(true)}
                variant="quiet"
                style={styles.timeButton}
                compact
              />
            </View>
          </View>
        </View>
        {showOpenPicker ? (
          <DateTimePicker
            value={timeToDate(openTime)}
            mode="time"
            is24Hour
            onValueChange={(_, selected) => {
              setShowOpenPicker(false);
              setOpenTime(dateToTime(selected));
            }}
            onDismiss={() => setShowOpenPicker(false)}
          />
        ) : null}
        {showClosePicker ? (
          <DateTimePicker
            value={timeToDate(closeTime)}
            mode="time"
            is24Hour
            onValueChange={(_, selected) => {
              setShowClosePicker(false);
              setCloseTime(dateToTime(selected));
            }}
            onDismiss={() => setShowClosePicker(false)}
          />
        ) : null}
        {formStatus ? (
          <Text style={{ color: colors.warning, fontFamily: font.medium, fontSize: typography.size.sm }}>{formStatus}</Text>
        ) : null}
        <View style={[styles.formActions, { gap: spacing.sm }]}>
          <Button
            title={t("common.save")}
            onPress={save}
            loading={saving}
            disabled={saving || extractingPhotoInfo || identityReviews.length > 0}
            icon={<Save size={18} color={colors.primary} />}
            style={styles.formActionButton}
          />
        </View>
        {editing ? (
          <Button
            title={t("common.delete")}
            onPress={deleteEditingPlace}
            variant="danger"
            icon={<Trash2 size={18} color={colors.danger} />}
          />
        ) : null}
      </ScrollView>
      <Modal visible={identityReviews.length > 0 && !photoReview && !cameraActive && !photoSourceTarget} transparent animationType="fade" onRequestClose={dismissPhotoIdentity}>
        <View style={[styles.photoSourceOverlay, { backgroundColor: colors.overlayStrong }]}>
          {identityReviews[0] ? (
            <PhotoIdentityReview key={identityReviews[0].uri + ':' + identityReviews[0].generation}
              uri={identityReviews[0].uri} oldName={identityReviews[0].oldName}
              photoName={identityReviews[0].details.placeName || ""} address={identityReviews[0].details.address}
              oldLocation={identityReviews[0].oldLocation} captureLocation={identityReviews[0].captureLocation}
              usePhotoLocation={usePhotoLocation} onLocationChange={setUsePhotoLocation}
              manualName={manualPhotoName} onManualNameChange={setManualPhotoName}
              onConfirm={resolvePhotoIdentity} onCancel={dismissPhotoIdentity} />
          ) : null}
        </View>
      </Modal>
      <Modal visible={Boolean(previewPhotoUri)} transparent animationType="fade" onRequestClose={() => setPreviewPhotoUri(undefined)}>
        <View style={[styles.previewOverlay, { backgroundColor: colors.overlayStrong }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPreviewPhotoUri(undefined)} />
          {previewPhotoUri ? <Image source={{ uri: previewPhotoUri }} resizeMode="contain" style={styles.previewImage} /> : null}
          <IconButton
            accessibilityLabel={t("common.cancel")}
            onPress={() => setPreviewPhotoUri(undefined)}
            icon={<X size={24} />}
            tone="ghost"
            size={48}
            radius={24}
            style={styles.previewCloseButton}
          />
        </View>
      </Modal>
      <Modal visible={Boolean(photoSourceTarget)} transparent animationType="fade" onRequestClose={() => setPhotoSourceTarget(undefined)}>
        <Pressable
          style={[styles.photoSourceOverlay, { backgroundColor: colors.overlayStrong }]}
          onPress={() => setPhotoSourceTarget(undefined)}
        >
          <View
            style={[
              styles.photoSourceSheet,
              {
                backgroundColor: colors.surfaceGlass,
                borderColor: colors.border,
                borderRadius: radius.lg,
                shadowColor: colors.shadow,
              },
              elevation.soft,
            ]}
          >
            <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.md, textAlign: "center" }}>
              {photoSourceTarget === "menu" ? t("add.photoTargetMenu") : t("add.photoTargetPlace")}
            </Text>
            <Button
              title={t("add.capture")}
              onPress={() => {
                const target = photoSourceTarget;
                setPhotoSourceTarget(undefined);
                if (target) {
                  void startCamera(target);
                }
              }}
              variant="primary"
              icon={<ImagePlus size={18} color={colors.primary} />}
              compact
            />
            <Button
              title={t("add.gallery")}
              disabled={photoSourceTarget === "place" && reserveVerificationSlot && photos.length >= 4}
              onPress={async () => {
                const target = photoSourceTarget;
                setPhotoSourceTarget(undefined);
                if (!target) {
                  return;
                }
                const uri = await pickFromGallery();
                if (uri) {
                  await openPhotoReview(uri, target);
                }
              }}
              variant="ghost"
              icon={<Plus size={18} color={colors.primary} />}
              compact
            />
            {photoSourceTarget === "place" && reserveVerificationSlot && photos.length >= 4 ? (
              <Text style={{ color: colors.textMuted, fontFamily: font.regular, fontSize: typography.size.xs, textAlign: "center" }}>{t("add.verificationPhotoSlot")}</Text>
            ) : null}
          </View>
        </Pressable>
      </Modal>
      <Modal
        visible={Boolean(photoReview)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setPhotoReview(undefined);
          setPendingPhotoReviews([]);
        }}
      >
        <GestureHandlerRootView style={styles.reviewOverlay}>
          <SafeAreaView style={[styles.reviewOverlay, { backgroundColor: colors.background }]}>
            <View style={[styles.reviewHeader, { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, gap: spacing.sm }]}>
              <Text style={{ color: colors.text, fontFamily: font.bold, fontSize: typography.size.md, flex: 1 }}>
                {t("add.reviewPhoto")}
              </Text>
              <IconButton
                accessibilityLabel={t("common.cancel")}
                hitSlop={8}
                disabled={photoReviewSaving}
                onPress={() => {
                  setPhotoReview(undefined);
                  setPendingPhotoReviews([]);
                }}
                icon={<X size={22} />}
                tone="ghost"
                size={44}
                radius={22}
              />
            </View>
            <View
              style={styles.reviewImageShell}
              onLayout={(event) => {
                const { width, height } = event.nativeEvent.layout;
                setReviewShellSize((current) => (current.width === width && current.height === height ? current : { width, height }));
              }}
            >
              {photoReview ? <Image source={{ uri: photoReview.uri }} resizeMode="contain" style={styles.reviewImage} /> : null}
              {photoReview?.cropMode === "crop" && reviewImageRect ? (
                <>
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.cropScrim,
                      {
                        backgroundColor: colors.overlay,
                        left: reviewImageRect.x,
                        top: reviewImageRect.y,
                        width: reviewImageRect.width,
                      },
                      cropScrimTopStyle,
                    ]}
                  />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.cropScrim,
                      {
                        backgroundColor: colors.overlay,
                        left: reviewImageRect.x,
                        width: reviewImageRect.width,
                      },
                      cropScrimBottomStyle,
                    ]}
                  />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.cropScrim,
                      {
                        backgroundColor: colors.overlay,
                        left: reviewImageRect.x,
                        top: reviewImageRect.y,
                      },
                      cropScrimLeftStyle,
                    ]}
                  />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.cropScrim,
                      {
                        backgroundColor: colors.overlay,
                        top: reviewImageRect.y,
                      },
                      cropScrimRightStyle,
                    ]}
                  />
                  <GestureDetector gesture={cropGestures.move}>
                    <Animated.View
                      collapsable={false}
                      style={[
                        styles.cropFrame,
                        {
                          borderColor: "#FFFFFF",
                          backgroundColor: "rgba(255,255,255,0.14)",
                          borderRadius: radius.sm,
                        },
                        cropFrameStyle,
                      ]}
                    />
                  </GestureDetector>
                  <GestureDetector gesture={cropGestures.topLeft}>
                    <Animated.View
                      collapsable={false}
                      style={[
                        styles.cropHandle,
                        {
                          backgroundColor: "#FFFFFF",
                          borderColor: "#111111",
                        },
                        cropHandleTopLeftStyle,
                      ]}
                    />
                  </GestureDetector>
                  <GestureDetector gesture={cropGestures.topRight}>
                    <Animated.View
                      collapsable={false}
                      style={[
                        styles.cropHandle,
                        {
                          backgroundColor: "#FFFFFF",
                          borderColor: "#111111",
                        },
                        cropHandleTopRightStyle,
                      ]}
                    />
                  </GestureDetector>
                  <GestureDetector gesture={cropGestures.bottomLeft}>
                    <Animated.View
                      collapsable={false}
                      style={[
                        styles.cropHandle,
                        {
                          backgroundColor: "#FFFFFF",
                          borderColor: "#111111",
                        },
                        cropHandleBottomLeftStyle,
                      ]}
                    />
                  </GestureDetector>
                  <GestureDetector gesture={cropGestures.bottomRight}>
                    <Animated.View
                      collapsable={false}
                      style={[
                        styles.cropHandle,
                        {
                          backgroundColor: "#FFFFFF",
                          borderColor: "#111111",
                        },
                        cropHandleBottomRightStyle,
                      ]}
                    />
                  </GestureDetector>
                </>
              ) : null}
            </View>
            <View style={[styles.reviewControls, { borderTopColor: colors.border, padding: spacing.md, gap: spacing.sm }]}>
              {reviewShots.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={[styles.reviewPhotoStrip, { gap: spacing.sm }]}
                >
                  {reviewShots.map((shot) => {
                    const selected = photoReview?.id === shot.id;
                    return (
                      <Pressable
                        key={shot.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        disabled={photoReviewSaving}
                        onPress={() => void switchReviewShot(shot.id)}
                        style={[
                          styles.reviewPhotoThumbShell,
                          {
                            borderColor: selected ? colors.primary : colors.glassBorder,
                            opacity: photoReviewSaving ? 0.6 : 1,
                          },
                        ]}
                      >
                        <Image source={{ uri: shot.uri }} style={styles.reviewPhotoThumb} />
                        <IconButton
                          accessibilityLabel={t("add.deletePhoto")}
                          hitSlop={8}
                          disabled={photoReviewSaving}
                          onPress={() => void deleteReviewShot(shot.id)}
                          icon={<Trash2 size={14} />}
                          tone="danger"
                          size={24}
                          radius={12}
                          style={styles.reviewPhotoDeleteButton}
                        />
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
              <View style={[styles.timeRow, { gap: spacing.sm }]}>
                <Button
                  title={t("add.fullPhoto")}
                  onPress={useFullPhotoPreview}
                  variant={photoReview?.cropMode === "review" ? "primary" : "ghost"}
                  disabled={photoReviewSaving}
                  style={styles.reviewOptionButton}
                />
                <Button
                  title={t("add.freeCrop")}
                  onPress={() => {
                    if (photoReview?.cropMode === "review") {
                      setPhotoReview((current) =>
                        current ? { ...current, uri: current.originalUri, crop: undefined, cropMode: "crop" } : current
                      );
                      return;
                    }
                    void applyCropPreview();
                  }}
                  variant={photoReview?.cropMode === "crop" ? "primary" : "ghost"}
                  disabled={photoReviewSaving}
                  loading={photoReviewSaving && photoReview?.cropMode === "crop"}
                  style={styles.reviewOptionButton}
                />
              </View>
              <View style={[styles.timeRow, { gap: spacing.sm }]}>
                <Button
                  title={t("add.retake")}
                  onPress={() => {
                    const target = photoReview?.target ?? "place";
                    setPhotoReview(undefined);
                    void startCamera(target);
                  }}
                  variant="secondary"
                  disabled={photoReviewSaving}
                  style={styles.reviewOptionButton}
                />
                <Button
                  title={t("add.usePhoto")}
                  onPress={saveReviewedPhoto}
                  loading={photoReviewSaving}
                  disabled={photoReviewSaving}
                  style={styles.reviewOptionButton}
                />
              </View>
            </View>
          </SafeAreaView>
          <ConfirmationDialog active={Boolean(photoReview)} />
        </GestureHandlerRootView>
      </Modal>
    </SafeAreaView>
  );
}

function mergeTerms(current: string[], incoming: string[], category: boolean, existingTerms: string[] = []) {
  return uniqueCanonicalTerms([...current, ...incoming], existingTerms, category);
}

function mergeSuggestionTerms(current: string[], incoming: string[], selected: string[], existingTerms: string[] = []) {
  const selectedKeys = new Set(selected.map(termKey));
  return uniqueCanonicalTerms([...current, ...incoming], existingTerms, false).filter((value) => !selectedKeys.has(termKey(value)));
}

function sameTerm(first: string, second: string) {
  return termKey(first) === termKey(second);
}

function termKey(value: string) {
  return getTermCompactIdentityKey(formatCustomTerm(value));
}

function uniqueCanonicalTerms(values: string[], existingTerms: string[] = [], category = false) {
  const seen = new Set<string>();
  return values
    .map((value) => (category ? getCanonicalCategory(value, existingTerms) : getCanonicalTag(value, existingTerms)))
    .map((value) => value.trim())
    .filter((value) => {
      const key = termKey(value);
      if (!value || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

function uniqueTerms(values: string[]) {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = termKey(value);
    if (!value.trim() || seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function getCanonicalTag(value: string, existingTerms: string[] = []) {
  const clean = formatCustomTerm(value);
  if (!clean) {
    return clean;
  }
  const cleanKey = termKey(clean);
  return existingTerms.find((term) => termKey(term) === cleanKey) ?? clean;
}

function mergePhoneNumberFields(current: string[], incoming: string[]) {
  const normalized = normalizePhoneNumbers([...current, ...incoming]);
  return normalized.length ? normalized : current.length ? current : [""];
}

function getPhotoCount(target: PhotoTarget, photos: string[], menuPhotos: string[]) {
  return target === "menu" ? menuPhotos.length : photos.length;
}

function clampCameraZoom(value: number) {
  return Math.max(0, Math.min(CAMERA_ZOOM_MAX, Number(value.toFixed(2))));
}

function getSelectedPhotoCrop(uri: string, selection: CropSelection): Promise<PhotoCrop | undefined> {
  return getImageSize(uri).then((size) => {
    if (!size.width || !size.height || selection.width <= 0 || selection.height <= 0) {
      return undefined;
    }
    const originX = Math.max(0, Math.round(selection.x * size.width));
    const originY = Math.max(0, Math.round(selection.y * size.height));
    const width = Math.min(size.width - originX, Math.round(selection.width * size.width));
    const height = Math.min(size.height - originY, Math.round(selection.height * size.height));
    if (width < 8 || height < 8) {
      return undefined;
    }
    return { originX, originY, width, height };
  });
}

function getImageSize(uri: string): Promise<Size> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => {
        resolve({ width, height });
      },
      () => resolve({ width: 0, height: 0 })
    );
  });
}

function getContainedRect(container: Size, image?: Size): Rect | undefined {
  if (!image?.width || !image.height || !container.width || !container.height) {
    return undefined;
  }
  const imageRatio = image.width / image.height;
  const containerRatio = container.width / container.height;
  const width = imageRatio > containerRatio ? container.width : container.height * imageRatio;
  const height = imageRatio > containerRatio ? container.width / imageRatio : container.height;
  return {
    x: (container.width - width) / 2,
    y: (container.height - height) / 2,
    width,
    height,
  };
}

function getNextCropSelectionWorklet(start: CropSelection, mode: CropGestureMode, dx: number, dy: number, rect: Rect): CropSelection {
  "worklet";
  const clampRange = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const deltaX = dx / rect.width;
  const deltaY = dy / rect.height;
  const minWidth = Math.min(0.42, Math.max(0.08, 54 / rect.width));
  const minHeight = Math.min(0.42, Math.max(0.08, 54 / rect.height));
  let next = { x: start.x, y: start.y, width: start.width, height: start.height };

  if (mode === "move") {
    next.x = clampRange(start.x + deltaX, 0, 1 - start.width);
    next.y = clampRange(start.y + deltaY, 0, 1 - start.height);
    return next;
  }

  const right = start.x + start.width;
  const bottom = start.y + start.height;
  if (mode === "topLeft" || mode === "bottomLeft") {
    next.x = clampRange(start.x + deltaX, 0, right - minWidth);
    next.width = right - next.x;
  }
  if (mode === "topRight" || mode === "bottomRight") {
    next.width = clampRange(start.width + deltaX, minWidth, 1 - start.x);
  }
  if (mode === "topLeft" || mode === "topRight") {
    next.y = clampRange(start.y + deltaY, 0, bottom - minHeight);
    next.height = bottom - next.y;
  }
  if (mode === "bottomLeft" || mode === "bottomRight") {
    next.height = clampRange(start.height + deltaY, minHeight, 1 - start.y);
  }

  return next;
}

function withSaveTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(fallback), timeoutMs);
    promise
      .then(resolve)
      .catch(() => resolve(fallback))
      .finally(() => clearTimeout(timeout));
  });
}

function getPreviousReturnTab(navigation: Props["navigation"]): ReturnTabName | undefined {
  const state = navigation.getState();
  const currentRoute = state.routes[state.index];
  const history = "history" in state && Array.isArray(state.history) ? state.history : [];
  for (const entry of [...history].reverse()) {
    if (!entry || typeof entry !== "object" || !("key" in entry) || entry.key === currentRoute?.key) {
      continue;
    }
    const historyRoute = state.routes.find((candidate) => candidate.key === entry.key);
    if (historyRoute && isReturnTab(historyRoute.name)) {
      return historyRoute.name;
    }
  }
  const previousRoute = state.routes[state.index - 1];
  return isReturnTab(previousRoute?.name) ? previousRoute.name : undefined;
}

function navigateToReturnTab(navigation: Props["navigation"], tab: ReturnTabName) {
  switch (tab) {
    case "Directory":
      navigation.navigate("Directory", undefined);
      return;
    case "Profile":
      navigation.navigate("Profile", undefined);
      return;
    case "ShoppingList":
      navigation.navigate("ShoppingList");
      return;
    case "MapTab":
    default:
      navigation.navigate("MapTab");
  }
}

function isReturnTab(value: unknown): value is ReturnTabName {
  return value === "MapTab" || value === "ShoppingList" || value === "Directory" || value === "Profile";
}

function dateToTime(date: Date) {
  const hours = date.getHours().toString().padStart(2, "0");
  const minutes = date.getMinutes().toString().padStart(2, "0");
  return `${hours}:${minutes}`;
}

function timeToDate(value: string) {
  const date = new Date();
  const [hours, minutes] = value.split(":").map(Number);
  if (!Number.isNaN(hours) && !Number.isNaN(minutes)) {
    date.setHours(hours, minutes, 0, 0);
  }
  return date;
}

const styles = StyleSheet.create({
  premiumHeader: {
    paddingVertical: 2,
  },
  headerMainRow: {
    alignItems: "center",
    gap: 10,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
    paddingTop: 0,
  },
  headerTools: {
    flexShrink: 0,
    alignItems: "center",
    gap: 8,
  },
  statusIndicator: {
    width: 108,
    height: 38,
    borderWidth: 1,
    overflow: "hidden",
    flexDirection: "row",
  },
  statusIconCell: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  statusDivider: {
    width: StyleSheet.hairlineWidth,
    height: "100%",
  },
  sectionCard: {
    borderWidth: 1,
  },
  photoStrip: {
    flexDirection: "row",
  },
  photoRow: {
    alignItems: "stretch",
  },
  photoRetryButton: {
    width: 124,
    maxWidth: "62%",
  },
  photoTargetActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  photoSourceOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  photoSourceSheet: {
    width: "70%",
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  photoStripScroll: {
    width: "100%",
  },
  photoContentRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  photoStatusPanel: {
    flex: 1,
    minWidth: 0,
    minHeight: 104,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  suggestionGroup: {
    gap: 8,
  },
  screen: {
    flex: 1,
    justifyContent: "center",
  },
  cameraScreen: {
    flex: 1,
    backgroundColor: "#000000",
  },
  cameraTopBar: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#000000",
  },
  cameraFlashButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#777777",
  },
  cameraFlashLabel: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },

  cameraViewport: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: "#000000",
    borderRadius: 18,
    marginHorizontal: 8,
  },
  cameraTouchLayer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 1,
  },
  cameraBottomTray: {
    minHeight: 188,
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center",
  },
  cameraZoomPresetRow: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  cameraZoomPreset: {
    minWidth: 42,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },

  cameraZoomReadout: {
    marginBottom: 4,
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  cameraActionRow: {
    width: "100%",
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  cameraSideSlot: {
    width: 92,
    minHeight: 78,
    alignItems: "center",
    justifyContent: "center",
  },
  cameraThumbnailShell: {
    width: 58,
    height: 58,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  cameraThumbnail: {
    width: "100%",
    height: "100%",
  },
  cameraShotCount: {
    position: "absolute",
    right: -1,
    top: -1,
    minWidth: 22,
    height: 22,
    borderBottomLeftRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  cameraShotCountText: {
    color: "#111111",
    fontSize: 12,
    fontWeight: "800",
  },

  cameraShotPreviewOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.72)",
  },
  cameraShotPreviewPanel: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 34,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    backgroundColor: "#050505",
  },
  cameraShotPreviewHeader: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cameraShotPreviewTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
  },
  cameraShotPreviewStrip: {
    gap: 12,
    paddingTop: 12,
  },
  cameraShotPreviewItem: {
    width: 112,
    height: 146,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  cameraShotPreviewImage: {
    width: "100%",
    height: "100%",
  },
  cameraShotPreviewIndex: {
    position: "absolute",
    left: 8,
    top: 8,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    overflow: "hidden",
    color: "#111111",
    backgroundColor: "#FFFFFF",
    textAlign: "center",
    lineHeight: 24,
    fontSize: 12,
    fontWeight: "800",
  },
  cameraShotPreviewDelete: {
    position: "absolute",
    right: 7,
    top: 7,
  },
  form: {
    paddingBottom: BOTTOM_TAB_HEIGHT + BOTTOM_DOCK_BOTTOM_GAP + 8,
  },
  formHeader: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
  },

  photo: {
    width: 104,
    height: 104,
  },
  photoWrapper: {
    width: 104,
    height: 104,
  },
  menuPhoto: {
    width: 104,
    height: 104,
  },
  menuPhotoWrapper: {
    width: 104,
    height: 104,
  },
  deletePhotoButton: {
    position: "absolute",
    top: 6,
    right: 6,
  },
  photoEmpty: {
    minHeight: 52,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },

  statusRow: {
    minHeight: 28,
    flexDirection: "row",
    alignItems: "center",
  },
  menuSection: {
    borderWidth: 1,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  sectionHeadingCopy: {
    flex: 1,
    gap: 2,
  },
  detailGroup: {
    width: "100%",
  },
  detailDivider: {
    width: "100%",
    height: StyleSheet.hairlineWidth,
  },
  suggestionsPanel: {
    borderWidth: 1,
  },
  compactField: {
    minHeight: 48,
  },
  compactFieldInput: {
    minHeight: 44,
  },
  miniMap: {
    height: 124,
    borderWidth: 1,
    overflow: "hidden",
  },
  locateButton: {
    position: "absolute",
    right: 10,
    top: 10,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  phoneFields: {},
  inlineButton: {
    alignSelf: "flex-start",
  },
  contactAddButton: {
    alignSelf: "stretch",
  },
  fieldDeleteButton: {
    elevation: 3,
    shadowOpacity: 0.14,
    shadowRadius: 6,
  },
  photoMenuAction: {
    width: "100%",
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  photoMenuButton: {
    alignSelf: "flex-start",
  },
  timeRow: {
    flexDirection: "row",
  },
  timeButton: {
    flex: 1,
  },
  formActions: {
    flexDirection: "row",
  },
  formActionButton: {
    flex: 1,
  },
  previewOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  previewImage: {
    width: "96%",
    height: "82%",
  },
  previewCloseButton: {
    position: "absolute",
    top: 48,
    right: 18,
  },
  reviewOverlay: {
    flex: 1,
  },
  reviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
  },
  reviewImageShell: {
    flex: 1.18,
    alignItems: "center",
    justifyContent: "center",
  },
  reviewImage: {
    width: "100%",
    height: "100%",
  },
  cropScrim: {
    position: "absolute",
  },
  cropFrame: {
    position: "absolute",
    borderWidth: 3,
    zIndex: 30,
    elevation: 30,
  },
  cropHandle: {
    position: "absolute",
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
    zIndex: 40,
    elevation: 40,
  },
  cropHandleTopLeft: {
    top: -24,
    left: -24,
  },
  cropHandleTopRight: {
    top: -24,
    right: -24,
  },
  cropHandleBottomLeft: {
    bottom: -24,
    left: -24,
  },
  cropHandleBottomRight: {
    right: -24,
    bottom: -24,
  },
  reviewControls: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  reviewPhotoStrip: {
    minHeight: 72,
    alignItems: "center",
    paddingVertical: 2,
  },
  reviewPhotoThumbShell: {
    width: 62,
    height: 62,
    borderRadius: 14,
    borderWidth: 3,
    overflow: "hidden",
    backgroundColor: "rgba(0,0,0,0.1)",
  },
  reviewPhotoThumb: {
    width: "100%",
    height: "100%",
  },
  reviewPhotoDeleteButton: {
    position: "absolute",
    top: 3,
    right: 3,
  },
  reviewOptionButton: {
    flex: 1,
  },
});
