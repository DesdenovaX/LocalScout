export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 40,
};

export const radius = {
  xs: 10,
  sm: 14,
  md: 18,
  lg: 24,
  xl: 32,
  pill: 999,
};

export const elevation = {
  glass: {
    elevation: 8,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
  },
  raised: {
    elevation: 14,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.18,
    shadowRadius: 30,
  },
  soft: {
    elevation: 4,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
  },
};

/**
 * 3D elevation system (Modern Premium + 3D direction).
 * Sells depth through a coherent face, soft contact shadow, and press compression,
 * without tilting the map or breaking OSM Carto legibility.
 *
 * Each key maps a semantic depth to the shadow recipe used in `LiftCard` /
 * floating chrome. `colors.edge` remains compatibility-only; never render it as
 * a separate shelf/rim View beneath a control.
 */
export const elevation3d = {
  /** Resting state for cards/popups — soft contact shadow + wide ambient. */
  resting: {
    shadowColor: "#4C1D95",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 10,
  },
  /** Hover/focused state — card lifts off the surface. */
  lifted: {
    shadowColor: "#4C1D95",
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.24,
    shadowRadius: 34,
    elevation: 20,
  },
  /** Pressed state — card compresses toward the surface. */
  pressed: {
    shadowColor: "#4C1D95",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  /** Primary FAB / CTA — strong ambient glow with a grounded contact shadow. */
  fab: {
    shadowColor: "#B56BFF",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.4,
    shadowRadius: 22,
    elevation: 18,
  },
  /** Inset highlight used on extruded tops (top-light). */
  insetTop: {
    shadowColor: "#FFFFFF",
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.55,
    shadowRadius: 4,
    elevation: 0,
  },
  /** Recessed ("well") state — for input fields: the field sits slightly *into* the surface. */
  field: {
    shadowColor: "#4C1D95",
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 1,
  },
  /** Focused/lifted field — the field rises out of the surface while typing. */
  fieldFocused: {
    shadowColor: "#B56BFF",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
  },
} as const;

export type Elevation3D = typeof elevation3d;
