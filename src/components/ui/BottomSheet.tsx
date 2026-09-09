import { PropsWithChildren, useEffect, useMemo, useRef } from "react";
import GorhomBottomSheet, { BottomSheetView } from "@gorhom/bottom-sheet";
import { useTheme } from "../../theme";

type AppBottomSheetProps = PropsWithChildren<{
  index?: number;
  snapPoints?: string[];
  enableDynamicSizing?: boolean;
  enablePanDownToClose?: boolean;
  enableContentPanningGesture?: boolean;
  wrapContent?: boolean;
  activeOffsetY?: number | [number, number];
  failOffsetX?: number | [number, number];
  onClose?: () => void;
  onIndexChange?: (index: number) => void;
}>;

export function BottomSheet({
  children,
  index = -1,
  snapPoints = ["45%", "82%"],
  enableDynamicSizing = true,
  enablePanDownToClose = true,
  enableContentPanningGesture = true,
  wrapContent = true,
  activeOffsetY,
  failOffsetX,
  onClose,
  onIndexChange,
}: AppBottomSheetProps) {
  const ref = useRef<GorhomBottomSheet>(null);
  const { colors, radius } = useTheme();
  const points = useMemo(() => snapPoints, [snapPoints]);

  useEffect(() => {
    if (index < 0) {
      ref.current?.close();
      return;
    }
    ref.current?.snapToIndex(index);
  }, [index]);

  return (
    <GorhomBottomSheet
      ref={ref}
      index={index}
      snapPoints={points}
      enableDynamicSizing={enableDynamicSizing}
      enablePanDownToClose={enablePanDownToClose}
      enableContentPanningGesture={enableContentPanningGesture}
      activeOffsetY={activeOffsetY}
      failOffsetX={failOffsetX}
      onChange={(nextIndex) => {
        onIndexChange?.(nextIndex);
        if (nextIndex === -1) {
          onClose?.();
        }
      }}
      backgroundStyle={{
        backgroundColor: colors.backgroundAlt,
        borderTopLeftRadius: radius.xl,
        borderTopRightRadius: radius.xl,
        borderWidth: 1,
        borderColor: colors.glassBorder,
      }}
      handleIndicatorStyle={{ backgroundColor: colors.primary, width: 72, height: 5 }}
    >
      {wrapContent ? <BottomSheetView>{children}</BottomSheetView> : children}
    </GorhomBottomSheet>
  );
}
