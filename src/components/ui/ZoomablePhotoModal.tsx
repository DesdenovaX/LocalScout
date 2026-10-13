import { useState } from "react";
import { Image } from "expo-image";
import { ZoomIn, ZoomOut, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Modal, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { runOnUI, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { IconButton } from "./IconButton";

const MAX_ZOOM = 4;

type ZoomablePhotoModalProps = {
  uri?: string;
  onClose: () => void;
};

export function ZoomablePhotoModal({ uri, onClose }: ZoomablePhotoModalProps) {
  return (
    <Modal visible={Boolean(uri)} transparent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.overlay}>
        {uri ? <ZoomablePhoto key={uri} uri={uri} onClose={onClose} /> : null}
      </GestureHandlerRootView>
    </Modal>
  );
}

function ZoomablePhoto({ uri, onClose }: { uri: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const fit =
    imageSize.width > 0 && imageSize.height > 0 && viewport.width > 0 && viewport.height > 0
      ? Math.min(viewport.width / imageSize.width, viewport.height / imageSize.height)
      : 0;
  const fittedWidth = fit ? imageSize.width * fit : viewport.width;
  const fittedHeight = fit ? imageSize.height * fit : viewport.height;

  const scale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const startScale = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startFocalX = useSharedValue(0);
  const startFocalY = useSharedValue(0);

  const pinch = Gesture.Pinch()
    .onStart((event) => {
      startScale.value = scale.value;
      startX.value = translateX.value;
      startY.value = translateY.value;
      startFocalX.value = event.focalX;
      startFocalY.value = event.focalY;
    })
    .onUpdate((event) => {
      const nextScale = Math.max(1, Math.min(MAX_ZOOM, startScale.value * event.scale));
      const ratio = nextScale / startScale.value;
      const nextX = event.focalX - viewport.width / 2 - ratio * (startFocalX.value - viewport.width / 2 - startX.value);
      const nextY = event.focalY - viewport.height / 2 - ratio * (startFocalY.value - viewport.height / 2 - startY.value);
      scale.value = nextScale;
      translateX.value = clampTranslation(nextX, fittedWidth, viewport.width, nextScale);
      translateY.value = clampTranslation(nextY, fittedHeight, viewport.height, nextScale);
    })
    .onEnd(() => {
      if (scale.value <= 1.01) {
        scale.value = withTiming(1);
        translateX.value = withTiming(0);
        translateY.value = withTiming(0);
      }
    });

  const pan = Gesture.Pan()
    .maxPointers(1)
    .onStart(() => {
      startX.value = translateX.value;
      startY.value = translateY.value;
    })
    .onUpdate((event) => {
      if (scale.value <= 1) return;
      translateX.value = clampTranslation(startX.value + event.translationX, fittedWidth, viewport.width, scale.value);
      translateY.value = clampTranslation(startY.value + event.translationY, fittedHeight, viewport.height, scale.value);
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd((event) => {
      if (scale.value > 1.1) {
        scale.value = withTiming(1);
        translateX.value = withTiming(0);
        translateY.value = withTiming(0);
        return;
      }
      const nextScale = 2.5;
      translateX.value = withTiming(
        clampTranslation((viewport.width / 2 - event.x) * (nextScale - 1), fittedWidth, viewport.width, nextScale)
      );
      translateY.value = withTiming(
        clampTranslation((viewport.height / 2 - event.y) * (nextScale - 1), fittedHeight, viewport.height, nextScale)
      );
      scale.value = withTiming(nextScale);
    });

  const animatedImageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }, { scale: scale.value }],
  }));

  const adjustZoom = (factor: number) => {
    runOnUI((zoomFactor: number) => {
      "worklet";
      const nextScale = Math.max(1, Math.min(MAX_ZOOM, scale.value * zoomFactor));
      scale.value = withTiming(nextScale);
      translateX.value = withTiming(clampTranslation(translateX.value, fittedWidth, viewport.width, nextScale));
      translateY.value = withTiming(clampTranslation(translateY.value, fittedHeight, viewport.height, nextScale));
    })(factor);
  };

  return (
    <View style={styles.overlay}>
      <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
        <View
          collapsable={false}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            setViewport((current) => (current.width === width && current.height === height ? current : { width, height }));
          }}
          style={styles.viewport}
        >
          <Animated.View style={[{ width: fittedWidth, height: fittedHeight }, animatedImageStyle]}>
            <Image
              source={{ uri }}
              allowDownscaling={false}
              contentFit="contain"
              onLoad={(event) => {
                const { width, height } = event.source;
                if (width > 0 && height > 0) {
                  setImageSize((current) => (current.width === width && current.height === height ? current : { width, height }));
                }
              }}
              style={styles.image}
            />
          </Animated.View>
        </View>
      </GestureDetector>
      <IconButton
        accessibilityLabel={t("details.closePhoto")}
        icon={<X size={24} />}
        onPress={onClose}
        size={48}
        radius={24}
        style={styles.closeButton}
        tone="ghost"
      />
      <View style={styles.zoomControls}>
        <IconButton
          accessibilityLabel={t("details.zoomOut")}
          icon={<ZoomOut size={22} />}
          onPress={() => adjustZoom(1 / 1.7)}
          size={44}
          radius={22}
          tone="ghost"
        />
        <IconButton
          accessibilityLabel={t("details.zoomIn")}
          icon={<ZoomIn size={22} />}
          onPress={() => adjustZoom(1.7)}
          size={44}
          radius={22}
          tone="ghost"
        />
      </View>
    </View>
  );
}

function clampTranslation(value: number, fittedLength: number, viewportLength: number, scale: number) {
  "worklet";
  const limit = Math.max(0, (fittedLength * scale - viewportLength) / 2);
  return Math.max(-limit, Math.min(limit, value));
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(7, 5, 18, 0.98)",
  },
  viewport: {
    flex: 1,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  closeButton: {
    position: "absolute",
    top: 48,
    right: 18,
  },
  zoomControls: {
    position: "absolute",
    bottom: 36,
    right: 18,
    flexDirection: "row",
    gap: 12,
  },
});
