import type { StyleSpecification } from "@maplibre/maplibre-gl-style-spec";

export const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
export type MapStyleId = "threeD" | "osm" | "satellite";

export type LocalScoutMapStyle = {
  id: MapStyleId;
  titleKey: string;
  descriptionKey: string;
  previewColors: string[];
  previewRoad: string;
  previewLabel: string;
  style: string | StyleSpecification;
};

const SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    "esri-world-imagery": {
      type: "raster",
      tiles: ["https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
      tileSize: 256,
      attribution: "Tiles © Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    },
  },
  layers: [
    {
      id: "esri-world-imagery",
      type: "raster",
      source: "esri-world-imagery",
    },
  ],
};

const OSM_CARTO_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    "osm-carto": {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "osm-carto",
      type: "raster",
      source: "osm-carto",
    },
  ],
};

export const MAP_STYLES: LocalScoutMapStyle[] = [
  {
    id: "osm",
    titleKey: "mapStyles.osm",
    descriptionKey: "mapStyles.osmDescription",
    previewColors: ["#F3EFE8", "#D9EBD2", "#EFE4D3"],
    previewRoad: "#FFFFFF",
    previewLabel: "OSM",
    style: OSM_CARTO_STYLE,
  },
  {
    id: "satellite",
    titleKey: "mapStyles.satellite",
    descriptionKey: "mapStyles.satelliteDescription",
    previewColors: ["#263C2C", "#5A6E43", "#8A7B4E"],
    previewRoad: "#D6C793",
    previewLabel: "SAT",
    style: SATELLITE_STYLE,
  },
  {
    id: "threeD",
    titleKey: "mapStyles.threeD",
    descriptionKey: "mapStyles.threeDDescription",
    previewColors: ["#DCD8CD", "#C9DEC0", "#F2E6D0"],
    previewRoad: "#E5A84C",
    previewLabel: "3D",
    style: MAP_STYLE_URL,
  },
];

export function getMapStyle(styleId: MapStyleId) {
  return MAP_STYLES.find((style) => style.id === styleId) ?? MAP_STYLES[0];
}
