import type { ViewStyle } from "react-native";

export const BOTTOM_DOCK_SIDE_INSET = 14;
export const BOTTOM_DOCK_BOTTOM_GAP = 2;
export const BOTTOM_TAB_HEIGHT = 68;

export function getBottomDockStyle({ bottomInset, mode, glow, raised, joined = false }: {
  bottomInset: number;
  mode: "light" | "dark";
  glow: string;
  raised: ViewStyle;
  joined?: boolean;
}): ViewStyle {
  return {
    position: "absolute",
    start: BOTTOM_DOCK_SIDE_INSET,
    end: BOTTOM_DOCK_SIDE_INSET,
    bottom: bottomInset + BOTTOM_DOCK_BOTTOM_GAP,
    backgroundColor: "transparent",
    borderTopColor: "transparent",
    borderWidth: 1,
    borderColor: mode === "dark" ? "rgba(216, 184, 255, 0.22)" : "rgba(124, 58, 237, 0.14)",
    borderRadius: 24,
    borderTopLeftRadius: joined ? 0 : 24,
    borderTopRightRadius: joined ? 0 : 24,
    borderTopWidth: joined ? 0 : 1,
    height: BOTTOM_TAB_HEIGHT,
    paddingBottom: 4,
    paddingTop: 4,
    overflow: "visible",
    ...raised,
    shadowColor: glow,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: mode === "dark" ? 0.34 : 0.2,
    shadowRadius: 24,
    zIndex: 120,
    elevation: 24,
  };
}
