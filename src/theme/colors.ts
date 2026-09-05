export type ThemeMode = "light" | "dark";

export type AppColors = {
  background: string;
  backgroundAlt: string;
  backgroundTint: string;
  surface: string;
  surfaceGlass: string;
  surfaceGlassStrong: string;
  elevated: string;
  elevatedGlass: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  textInverse: string;
  border: string;
  borderStrong: string;
  glassBorder: string;
  primary: string;
  primarySoft: string;
  primaryGlass: string;
  primaryStrong: string;
  secondary: string;
  secondarySoft: string;
  accent: string;
  accentSoft: string;
  category: string;
  categorySoft: string;
  categoryGlass: string;
  categoryBorder: string;
  tag: string;
  tagSoft: string;
  tagGlass: string;
  tagBorder: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
  successSoft: string;
  pinPersonal: string;
  pinCommunity: string;
  clusterLow: string;
  clusterMid: string;
  clusterHigh: string;
  overlay: string;
  overlayStrong: string;
  input: string;
  shadow: string;
  glow: string;
  separator: string;
  edge: string;
};

export const colors: Record<ThemeMode, AppColors> = {
  light: {
    background: "#F7F4FF",
    backgroundAlt: "#FFFFFF",
    backgroundTint: "rgba(124, 58, 237, 0.07)",
    surface: "rgba(255, 255, 255, 0.78)",
    surfaceGlass: "rgba(255, 255, 255, 0.62)",
    surfaceGlassStrong: "rgba(255, 255, 255, 0.88)",
    elevated: "rgba(255, 255, 255, 0.92)",
    elevatedGlass: "rgba(255, 255, 255, 0.72)",
    text: "#111024",
    textMuted: "#77718F",
    textSubtle: "#9B94AD",
    textInverse: "#FFFFFF",
    border: "rgba(111, 85, 160, 0.18)",
    borderStrong: "rgba(124, 58, 237, 0.34)",
    glassBorder: "rgba(255, 255, 255, 0.72)",
    primary: "#7C3AED",
    primarySoft: "rgba(124, 58, 237, 0.13)",
    primaryGlass: "rgba(124, 58, 237, 0.20)",
    primaryStrong: "#5B21B6",
    secondary: "#0E7490",
    secondarySoft: "rgba(14, 116, 144, 0.12)",
    accent: "#A855F7",
    accentSoft: "rgba(168, 85, 247, 0.14)",
    category: "#6D5EF6",
    categorySoft: "rgba(109, 94, 246, 0.13)",
    categoryGlass: "rgba(109, 94, 246, 0.18)",
    categoryBorder: "rgba(109, 94, 246, 0.36)",
    tag: "#0891B2",
    tagSoft: "rgba(8, 145, 178, 0.12)",
    tagGlass: "rgba(8, 145, 178, 0.18)",
    tagBorder: "rgba(8, 145, 178, 0.34)",
    danger: "#DC2626",
    dangerSoft: "rgba(220, 38, 38, 0.12)",
    warning: "#D97706",
    warningSoft: "rgba(217, 119, 6, 0.14)",
    success: "#16A34A",
    successSoft: "rgba(22, 163, 74, 0.12)",
    pinPersonal: "#7C3AED",
    pinCommunity: "#0891B2",
    clusterLow: "#10B981",
    clusterMid: "#F59E0B",
    clusterHigh: "#EC4899",
    overlay: "rgba(17, 16, 36, 0.42)",
    overlayStrong: "rgba(17, 16, 36, 0.72)",
    input: "rgba(255, 255, 255, 0.58)",
    shadow: "rgba(73, 42, 118, 0.18)",
    glow: "rgba(124, 58, 237, 0.24)",
    separator: "rgba(111, 85, 160, 0.14)",
    edge: "rgba(124, 58, 237, 0.16)",
  },
  dark: {
    background: "#070611",
    backgroundAlt: "#0D0A1C",
    backgroundTint: "rgba(124, 58, 237, 0.10)",
    surface: "rgba(22, 18, 42, 0.82)",
    surfaceGlass: "rgba(31, 24, 57, 0.62)",
    surfaceGlassStrong: "rgba(35, 27, 63, 0.90)",
    elevated: "rgba(35, 27, 63, 0.88)",
    elevatedGlass: "rgba(46, 35, 80, 0.62)",
    text: "#F8F7FF",
    textMuted: "#B9B1CF",
    textSubtle: "#8E84A8",
    textInverse: "#0D0A1C",
    border: "rgba(188, 163, 255, 0.18)",
    borderStrong: "rgba(196, 151, 255, 0.36)",
    glassBorder: "rgba(255, 255, 255, 0.12)",
    primary: "#B56BFF",
    primarySoft: "rgba(181, 107, 255, 0.16)",
    primaryGlass: "rgba(181, 107, 255, 0.24)",
    primaryStrong: "#8B5CF6",
    secondary: "#22D3EE",
    secondarySoft: "rgba(34, 211, 238, 0.14)",
    accent: "#D946EF",
    accentSoft: "rgba(217, 70, 239, 0.16)",
    category: "#A78BFA",
    categorySoft: "rgba(167, 139, 250, 0.16)",
    categoryGlass: "rgba(167, 139, 250, 0.22)",
    categoryBorder: "rgba(167, 139, 250, 0.42)",
    tag: "#22D3EE",
    tagSoft: "rgba(34, 211, 238, 0.14)",
    tagGlass: "rgba(34, 211, 238, 0.20)",
    tagBorder: "rgba(34, 211, 238, 0.36)",
    danger: "#FB7185",
    dangerSoft: "rgba(251, 113, 133, 0.16)",
    warning: "#FBBF24",
    warningSoft: "rgba(251, 191, 36, 0.16)",
    success: "#4ADE80",
    successSoft: "rgba(74, 222, 128, 0.14)",
    pinPersonal: "#B56BFF",
    pinCommunity: "#22D3EE",
    clusterLow: "#34D399",
    clusterMid: "#FBBF24",
    clusterHigh: "#F472B6",
    overlay: "rgba(5, 4, 12, 0.64)",
    overlayStrong: "rgba(5, 4, 12, 0.82)",
    input: "rgba(31, 24, 57, 0.70)",
    shadow: "rgba(0, 0, 0, 0.46)",
    glow: "rgba(181, 107, 255, 0.32)",
    separator: "rgba(188, 163, 255, 0.12)",
    edge: "rgba(214, 180, 254, 0.42)",
  },
};
