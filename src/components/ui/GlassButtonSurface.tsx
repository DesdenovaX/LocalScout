import { Canvas, Box, BoxShadow, LinearGradient, RoundedRect, RadialGradient, rect, rrect, vec } from "@shopify/react-native-skia";
import { useState } from "react";
import { LayoutChangeEvent, StyleSheet, View } from "react-native";

type GlassButtonTone = "primary" | "secondary" | "ghost" | "danger";
type GlassButtonMode = "light" | "dark";

type GlassButtonSurfaceProps = {
  tone: GlassButtonTone;
  mode: GlassButtonMode;
  compact?: boolean;
};

const SIZE = {
  normal: { height: 52, inset: 5, radius: 26 },
  compact: { height: 42, inset: 4, radius: 21 },
};

export function GlassButtonSurface({ tone, mode, compact }: GlassButtonSurfaceProps) {
  const [width, setWidth] = useState(0);
  const h = compact ? SIZE.compact.height : SIZE.normal.height;
  const inset = compact ? SIZE.compact.inset : SIZE.normal.inset;
  const radius = compact ? SIZE.compact.radius : SIZE.normal.radius;
  const palette = getPalette(tone, mode);
  const w = Math.max(width, 1);
  const outer = rrect(rect(0, 0, w, h), h / 2, h / 2);
  const inner = rrect(rect(inset, inset, w - inset * 2, h - inset * 2), radius - inset, radius - inset);
  const highlightY = compact ? 7 : 9;
  const highlightHeight = compact ? 3 : 4;
  const depthHeight = compact ? 9 : 12;
  const onLayout = (event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth !== width) {
      setWidth(nextWidth);
    }
  };

  return (
    <View pointerEvents="none" onLayout={onLayout} style={StyleSheet.absoluteFill}>
      {width > 0 ? (
        <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Box box={outer} color={palette.outer}>
            <BoxShadow dx={0} dy={compact ? 5 : 8} blur={compact ? 10 : 14} color={palette.outerShadow} />
            <BoxShadow dx={0} dy={-1} blur={3} color={palette.outerTopLight} inner />
          </Box>
          <Box box={inner} color={palette.innerBase}>
            <BoxShadow dx={0} dy={compact ? 5 : 7} blur={compact ? 9 : 12} color={palette.innerShadow} />
            <BoxShadow dx={0} dy={-3} blur={compact ? 7 : 9} color={palette.innerTopLight} inner />
            <BoxShadow dx={0} dy={4} blur={compact ? 8 : 11} color={palette.innerBottomShade} inner />
          </Box>
          <RoundedRect x={inset} y={inset} width={w - inset * 2} height={h - inset * 2} r={radius - inset}>
            <LinearGradient start={vec(w * 0.1, inset)} end={vec(w * 0.9, h - inset)} colors={palette.gradient} />
          </RoundedRect>
          <RoundedRect
            x={inset + 4}
            y={h - depthHeight - inset}
            width={w - inset * 2 - 8}
            height={depthHeight}
            r={radius - inset - 3}
            color={palette.depth}
          />
          {tone === "primary" ? (
            <RoundedRect
              x={w * (compact ? 0.37 : 0.38)}
              y={highlightY}
              width={w * (compact ? 0.26 : 0.24)}
              height={highlightHeight}
              r={highlightHeight / 2}
              color={palette.highlight}
            />
          ) : null}
          <RoundedRect
            x={inset + 1}
            y={inset + 1}
            width={w - inset * 2 - 2}
            height={h - inset * 2 - 2}
            r={radius - inset - 1}
            style="stroke"
            strokeWidth={1.2}
            color={palette.rim}
          />
          <RoundedRect
            x={inset + 3}
            y={inset + 3}
            width={w - inset * 2 - 6}
            height={h - inset * 2 - 6}
            r={radius - inset - 3}
            style="stroke"
            strokeWidth={0.6}
            color={palette.innerRim}
          />
          <RoundedRect x={inset + 7} y={inset + 3} width={w - inset * 2 - 14} height={h / 2} r={radius - inset - 4}>
            <RadialGradient c={vec(w / 2, inset + 7)} r={Math.max(w * 0.42, compact ? 42 : 48)} colors={palette.gloss} />
          </RoundedRect>
        </Canvas>
      ) : null}
    </View>
  );
}

function getPalette(tone: GlassButtonTone, mode: GlassButtonMode) {
  const dark = mode === "dark";
  if (tone === "danger") {
    return dark
      ? {
          outer: "rgba(251, 113, 133, 0.05)",
          outerShadow: "rgba(0, 0, 0, 0.16)",
          outerTopLight: "rgba(255, 214, 221, 0.08)",
          innerBase: "rgba(24, 20, 37, 0.94)",
          innerShadow: "rgba(0, 0, 0, 0.22)",
          innerTopLight: "rgba(255, 205, 214, 0.08)",
          innerBottomShade: "rgba(251, 113, 133, 0.05)",
          gradient: ["rgba(255, 205, 214, 0.07)", "rgba(251, 113, 133, 0.05)", "rgba(24, 20, 37, 0.94)"],
          depth: "rgba(251, 113, 133, 0.05)",
          highlight: "rgba(255, 238, 242, 0.08)",
          rim: "rgba(251, 113, 133, 0.34)",
          innerRim: "rgba(255, 211, 219, 0.10)",
          gloss: ["rgba(255, 219, 226, 0.07)", "rgba(255, 219, 226, 0.02)", "rgba(255, 219, 226, 0)"],
        }
      : {
          outer: "rgba(254, 202, 202, 0.14)",
          outerShadow: "rgba(73, 42, 118, 0.08)",
          outerTopLight: "rgba(255, 255, 255, 0.54)",
          innerBase: "rgba(255, 253, 254, 0.96)",
          innerShadow: "rgba(220, 38, 38, 0.08)",
          innerTopLight: "rgba(255, 255, 255, 0.62)",
          innerBottomShade: "rgba(248, 113, 113, 0.05)",
          gradient: ["rgba(255, 255, 255, 0.82)", "rgba(255, 246, 248, 0.82)", "rgba(248, 113, 113, 0.06)"],
          depth: "rgba(248, 113, 113, 0.05)",
          highlight: "rgba(255, 255, 255, 0.44)",
          rim: "rgba(248, 113, 113, 0.28)",
          innerRim: "rgba(255, 255, 255, 0.58)",
          gloss: ["rgba(255, 255, 255, 0.38)", "rgba(255, 255, 255, 0.12)", "rgba(255, 255, 255, 0)"],
        };
  }
  if (tone === "secondary") {
    return dark
      ? {
          outer: "rgba(34, 211, 238, 0.05)",
          outerShadow: "rgba(0, 0, 0, 0.16)",
          outerTopLight: "rgba(199, 249, 255, 0.08)",
          innerBase: "rgba(22, 22, 42, 0.94)",
          innerShadow: "rgba(0, 0, 0, 0.22)",
          innerTopLight: "rgba(190, 246, 255, 0.08)",
          innerBottomShade: "rgba(34, 211, 238, 0.05)",
          gradient: ["rgba(180, 246, 255, 0.07)", "rgba(34, 211, 238, 0.05)", "rgba(22, 22, 42, 0.94)"],
          depth: "rgba(34, 211, 238, 0.05)",
          highlight: "rgba(231, 253, 255, 0.08)",
          rim: "rgba(34, 211, 238, 0.28)",
          innerRim: "rgba(205, 250, 255, 0.08)",
          gloss: ["rgba(205, 250, 255, 0.07)", "rgba(205, 250, 255, 0.02)", "rgba(205, 250, 255, 0)"],
        }
      : {
          outer: "rgba(14, 116, 144, 0.08)",
          outerShadow: "rgba(73, 42, 118, 0.08)",
          outerTopLight: "rgba(255, 255, 255, 0.54)",
          innerBase: "rgba(253, 254, 255, 0.96)",
          innerShadow: "rgba(14, 116, 144, 0.08)",
          innerTopLight: "rgba(255, 255, 255, 0.62)",
          innerBottomShade: "rgba(14, 116, 144, 0.05)",
          gradient: ["rgba(255, 255, 255, 0.82)", "rgba(244, 253, 255, 0.82)", "rgba(14, 116, 144, 0.06)"],
          depth: "rgba(14, 116, 144, 0.05)",
          highlight: "rgba(255, 255, 255, 0.46)",
          rim: "rgba(14, 116, 144, 0.22)",
          innerRim: "rgba(255, 255, 255, 0.58)",
          gloss: ["rgba(255, 255, 255, 0.38)", "rgba(255, 255, 255, 0.12)", "rgba(255, 255, 255, 0)"],
        };
  }
  const purple = dark
    ? {
        outer: "rgba(181, 107, 255, 0.10)",
        outerShadow: "rgba(181, 107, 255, 0.16)",
        outerTopLight: "rgba(238, 218, 255, 0.12)",
        innerBase: "rgba(28, 20, 54, 0.94)",
        innerShadow: "rgba(0, 0, 0, 0.28)",
        innerTopLight: "rgba(238, 218, 255, 0.12)",
        innerBottomShade: "rgba(181, 107, 255, 0.08)",
        gradient: ["rgba(223, 195, 255, 0.12)", "rgba(181, 107, 255, 0.10)", "rgba(28, 20, 54, 0.94)"],
        depth: "rgba(181, 107, 255, 0.08)",
        highlight: "rgba(244, 232, 255, 0.14)",
        rim: "rgba(190, 124, 255, 0.38)",
        innerRim: "rgba(241, 220, 255, 0.10)",
        gloss: ["rgba(241, 220, 255, 0.10)", "rgba(241, 220, 255, 0.03)", "rgba(241, 220, 255, 0)"],
      }
    : {
        outer: "rgba(124, 58, 237, 0.11)",
        outerShadow: "rgba(124, 58, 237, 0.10)",
        outerTopLight: "rgba(255, 255, 255, 0.64)",
        innerBase: "rgba(253, 251, 255, 0.96)",
        innerShadow: "rgba(124, 58, 237, 0.09)",
        innerTopLight: "rgba(255, 255, 255, 0.72)",
        innerBottomShade: "rgba(124, 58, 237, 0.08)",
        gradient: ["rgba(255, 255, 255, 0.90)", "rgba(248, 242, 255, 0.86)", "rgba(124, 58, 237, 0.10)"],
        depth: "rgba(124, 58, 237, 0.07)",
        highlight: "rgba(255, 255, 255, 0.58)",
        rim: "rgba(124, 58, 237, 0.32)",
        innerRim: "rgba(255, 255, 255, 0.60)",
        gloss: ["rgba(255, 255, 255, 0.40)", "rgba(255, 255, 255, 0.13)", "rgba(255, 255, 255, 0)"],
      };
  if (tone === "ghost") {
    return {
      ...purple,
      outer: dark ? "rgba(181, 107, 255, 0.14)" : "rgba(124, 58, 237, 0.10)",
      innerBase: dark ? "rgba(35, 22, 68, 0.72)" : "rgba(255, 255, 255, 0.78)",
      depth: dark ? "rgba(20, 8, 42, 0.26)" : "rgba(124, 58, 237, 0.07)",
    };
  }
  return purple;
}
