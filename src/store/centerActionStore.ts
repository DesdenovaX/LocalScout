import { create } from "zustand";

export type CenterActionIcon = "plus" | "camera" | "mic";

type CenterActionConfig = {
  icon?: CenterActionIcon;
  labelKey?: string;
  onPress?: () => void;
};

type CenterActionState = {
  icon: CenterActionIcon;
  labelKey: string;
  onPress?: () => void;
  clearCenterAction: () => void;
  setCenterAction: (config: CenterActionConfig) => void;
};

const defaultCenterAction = {
  icon: "plus" as CenterActionIcon,
  labelKey: "tabs.add",
  onPress: undefined,
};

export const useCenterActionStore = create<CenterActionState>((set) => ({
  ...defaultCenterAction,
  clearCenterAction: () => set(defaultCenterAction),
  setCenterAction: (config) =>
    set({
      icon: config.icon ?? defaultCenterAction.icon,
      labelKey: config.labelKey ?? defaultCenterAction.labelKey,
      onPress: config.onPress,
    }),
}));
