import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CameraView } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { requestCameraPermission, requestMediaLibraryPermission } from "../services/permissions";

type CameraPermission = Awaited<ReturnType<typeof Camera.getCameraPermissionsAsync>>;

export function useCamera() {
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, setPermission] = useState<CameraPermission | undefined>();

  useEffect(() => {
    let mounted = true;
    Camera.getCameraPermissionsAsync().then((current) => {
      if (mounted) {
        setPermission(current);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const requestPermission = useCallback(async () => {
    const nextPermission = await requestCameraPermission();
    setPermission(nextPermission);
    return nextPermission;
  }, []);

  const captureRaw = useCallback(async () => {
    const photo = await cameraRef.current?.takePictureAsync({
      quality: 1,
      shutterSound: false,
      skipProcessing: false,
    });
    if (!photo?.uri) {
      return undefined;
    }
    return photo.uri;
  }, []);

  const capture = useCallback(async () => {
    const uri = await captureRaw();
    return uri;
  }, [captureRaw]);

  const pickFromGallery = useCallback(async () => {
    const mediaPermission = await requestMediaLibraryPermission();
    if (!mediaPermission.granted) {
      return undefined;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      allowsMultipleSelection: false,
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
    });
    if (result.canceled || !result.assets[0]?.uri) {
      return undefined;
    }
    return result.assets[0].uri;
  }, []);

  return {
    CameraView,
    cameraRef,
    permission,
    requestPermission,
    capture,
    captureRaw,
    pickFromGallery,
  };
}
