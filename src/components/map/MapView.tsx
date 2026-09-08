import {
  Camera,
  Map as MapLibreMap,
  type MapRef,
  Marker,
  PressEvent,
  PressEventWithFeatures,
  UserLocation,
  type CameraRef,
  GeoJSONSource,
  Layer,
  type ViewState,
  type ViewStateChangeEvent,
} from "@maplibre/maplibre-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NativeSyntheticEvent, StyleSheet, Text, View } from "react-native";
import { Place, PlaceLocation } from "../../types/place";
import { getMapStyle, MapStyleId } from "../../services/mapStyles";
import { distanceMeters } from "../../services/location";
import { useTheme } from "../../theme";
import { PlacePin } from "./PlacePin";
import { PlacePopup } from "./PlacePopup";

type LocalScoutMapProps = {
  places?: Place[];
  center?: PlaceLocation;
  distanceOrigin?: PlaceLocation;
  selectedPlaceId?: string;
  onSelectPlace?: (place: Place) => void;
  onDismissPlace?: () => void;
  onDetails?: (place: Place) => void;
  onLocationChange?: (location: PlaceLocation) => void;
  styleId?: MapStyleId;
  zoom?: number;
  mini?: boolean;
  /** Inset frame around the map on full screens: pushes the map in from top/sides. */
  frame?: { top: number; side: number };
  popupBottomOffset?: number;
  cameraPadding?: {
    top?: number;
    right?: number;
    bottom?: number;
    left?: number;
  };
  cameraRequest?: number;
  /** CR-20: recenter when `center` changes without an explicit cameraRequest. */
  followCenter?: boolean;
  northRequest?: number;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  onViewportChange?: (viewport: MapViewport) => void;
};

export type MapViewport = {
  bounds: {
    west: number;
    south: number;
    east: number;
    north: number;
  };
  zoom: number;
};

const DEFAULT_CENTER: PlaceLocation = {
  latitude: 30.0444,
  longitude: 31.2357,
};

const MAP_MIN_ZOOM = 2;
const MAP_MAX_ZOOM = 20;
const PLACE_CLUSTER_START_PERCENT = 75;
const PLACE_CLUSTER_MAX_ZOOM = MAP_MIN_ZOOM + ((MAP_MAX_ZOOM - MAP_MIN_ZOOM) * PLACE_CLUSTER_START_PERCENT) / 100;
const MAX_RENDERED_PLACE_MARKERS = 800;
const PLACE_PIN_DIAMETER = 22;
const CLUSTER_MARKER_DIAMETER = 58;

type PlaceFeatureProperties = {
  kind: "place" | "cluster";
  id?: string;
  name?: string;
  count?: number;
  countLabel?: string;
};

export function LocalScoutMap({
  places = [],
  center,
  distanceOrigin,
  selectedPlaceId,
  onSelectPlace,
  onDismissPlace,
  onDetails,
  onLocationChange,
  styleId = "osm",
  zoom,
  mini,
  frame,
  popupBottomOffset = 18,
  cameraPadding,
  cameraRequest,
  followCenter = false,
  northRequest,
  onGestureStart,
  onGestureEnd,
  onViewportChange,
}: LocalScoutMapProps) {
  const mapCenter = center ?? (mini ? places[0]?.location : undefined) ?? DEFAULT_CENTER;
  const mapStyle = getMapStyle(styleId);
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [internalSelectedPlaceId, setInternalSelectedPlaceId] = useState<string | undefined>();
  const { colors } = useTheme();
  const [bearingOverride, setBearingOverride] = useState<{ styleId: MapStyleId; bearing: number } | undefined>();
  const [mapLayout, setMapLayout] = useState({ width: 0, height: 0 });
  const [viewportBounds, setViewportBounds] = useState<MapViewport["bounds"] | undefined>();
  const placeById = useMemo(() => new Map(places.map((place) => [place.id, place])), [places]);
  const activePlaceId = selectedPlaceId ?? internalSelectedPlaceId;
  const activePlace = activePlaceId ? placeById.get(activePlaceId) : undefined;
  const activePlaceDistance =
    (distanceOrigin ?? center) && activePlace
      ? distanceMeters((distanceOrigin ?? center) as PlaceLocation, activePlace.location)
      : undefined;
  const use3dCamera = !mini && styleId === "threeD";
  const defaultZoom = mini ? (styleId === "osm" ? 17 : 16.6) : use3dCamera ? 15.4 : styleId === "osm" ? 15.55 : 15.2;
  const resolvedZoom = zoom ?? defaultZoom;
  const resolvedPitch = use3dCamera ? 58 : 0;
  const defaultBearing = use3dCamera ? -24 : 0;
  const resolvedBearing = bearingOverride?.styleId === styleId ? bearingOverride.bearing : defaultBearing;
  const [viewportZoom, setViewportZoom] = useState(resolvedZoom);
  // Cluster whenever zoom is low OR the loaded set exceeds the custom-marker
  // render cap: previously an unclustered >800-place set produced an EMPTY
  // marker array while all native layers stayed hidden — a populated map
  // rendered blank at the normal default zoom (audit P1).
  const shouldClusterPlaces = !mini && (viewportZoom <= PLACE_CLUSTER_MAX_ZOOM || places.length > MAX_RENDERED_PLACE_MARKERS);
  const nativePlaceLayerVisibility = "none";
  const [initialViewState] = useState(() => ({
    center: [mapCenter.longitude, mapCenter.latitude] as [number, number],
    zoom: resolvedZoom,
    pitch: resolvedPitch,
    bearing: resolvedBearing,
    padding: cameraPadding,
  }));

  const placesGeoJson = useMemo(
    () =>
      buildPlaceFeatureCollection(places, {
        bounds: viewportBounds,
        layout: mapLayout,
        shouldCluster: shouldClusterPlaces,
        zoom: viewportZoom,
      }),
    [mapLayout, places, shouldClusterPlaces, viewportBounds, viewportZoom]
  );
  const markerFeatures = useMemo(() => {
    if (mini) {
      return [];
    }
    if (shouldClusterPlaces) {
      return placesGeoJson.features;
    }
    // With clustering forced on for over-cap sets, reaching here means the
    // feature count is within the cap — render it.
    return placesGeoJson.features;
  }, [mini, placesGeoJson.features, shouldClusterPlaces]);

  const emitViewportChange = useCallback(
    (viewState: Pick<ViewState, "bounds" | "zoom">) => {
      const [west, south, east, north] = viewState.bounds;
      if (![west, south, east, north, viewState.zoom].every(Number.isFinite)) {
        return;
      }
      setViewportZoom(viewState.zoom);
      setViewportBounds({ west, south, east, north });
      onViewportChange?.({
        bounds: { west, south, east, north },
        zoom: viewState.zoom,
      });
    },
    [onViewportChange]
  );

  const emitCurrentViewport = useCallback(() => {
    if (!onViewportChange) {
      return;
    }
    mapRef.current
      ?.getViewState()
      .then(emitViewportChange)
      .catch(() => undefined);
  }, [emitViewportChange, onViewportChange]);

  const cameraCenterLatitude = center?.latitude;
  const cameraCenterLongitude = center?.longitude;
  const cameraPaddingBottom = cameraPadding?.bottom;
  const cameraPaddingLeft = cameraPadding?.left;
  const cameraPaddingRight = cameraPadding?.right;
  const cameraPaddingTop = cameraPadding?.top;
  const hasCameraPadding = cameraPadding !== undefined;

  useEffect(() => {
    // CR-20: callers may either drive the camera explicitly (cameraRequest
    // counter) or opt into following meaningful center changes (followCenter),
    // so an async-arriving location no longer leaves the map at the initial
    // fallback center.
    if (!(cameraRequest !== undefined || followCenter) || cameraCenterLatitude === undefined || cameraCenterLongitude === undefined) {
      return;
    }
    cameraRef.current?.flyTo({
      center: [cameraCenterLongitude, cameraCenterLatitude],
      zoom: resolvedZoom,
      pitch: resolvedPitch,
      bearing: resolvedBearing,
      padding: hasCameraPadding
        ? { bottom: cameraPaddingBottom, left: cameraPaddingLeft, right: cameraPaddingRight, top: cameraPaddingTop }
        : undefined,
      easing: "fly",
      duration: 650,
    });
  }, [
    cameraCenterLatitude,
    cameraCenterLongitude,
    cameraPaddingBottom,
    cameraPaddingLeft,
    cameraPaddingRight,
    cameraPaddingTop,
    cameraRequest,
    followCenter,
    hasCameraPadding,
    resolvedBearing,
    resolvedPitch,
    resolvedZoom,
  ]);

  useEffect(() => {
    if (northRequest === undefined) {
      return;
    }
    setBearingOverride({ styleId, bearing: 0 });
    cameraRef.current?.setStop({
      bearing: 0,
      pitch: resolvedPitch,
      easing: "ease",
      duration: 360,
    });
  }, [northRequest, resolvedPitch, styleId]);

  const handleMapPress = (event: NativeSyntheticEvent<PressEvent>) => {
    if (activePlaceId) {
      setInternalSelectedPlaceId(undefined);
      onDismissPlace?.();
    }

    if (!mini) {
      return;
    }
    if (!onLocationChange) {
      return;
    }
    const [longitude, latitude] = event.nativeEvent.lngLat;
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      onLocationChange({ latitude, longitude });
    }
  };

  const onShapePress = (event: NativeSyntheticEvent<PressEventWithFeatures>) => {
    event.stopPropagation();
    const feature = event.nativeEvent.features?.[0];
    if (feature?.properties?.kind === "cluster") {
      const geometry = feature.geometry;
      const coordinates = geometry?.type === "Point" ? geometry.coordinates : undefined;
      if (Array.isArray(coordinates)) {
        cameraRef.current?.flyTo({
          center: [Number(coordinates[0]), Number(coordinates[1])],
          zoom: Math.min(18, Math.max(viewportZoom + 2.2, PLACE_CLUSTER_MAX_ZOOM + 0.35)),
          pitch: resolvedPitch,
          bearing: resolvedBearing,
          padding: cameraPadding,
          easing: "fly",
          duration: 520,
        });
      }
      return;
    }
    const placeId = typeof feature?.properties?.id === "string" ? feature.properties.id : undefined;
    if (!placeId) {
      return;
    }
    const place = placeById.get(placeId);
    if (place) {
      setInternalSelectedPlaceId(placeId);
      onSelectPlace?.(place);
    }
  };

  const focusCluster = (coordinates: GeoJSON.Position) => {
    cameraRef.current?.flyTo({
      center: [Number(coordinates[0]), Number(coordinates[1])],
      zoom: Math.min(18, Math.max(viewportZoom + 2.2, PLACE_CLUSTER_MAX_ZOOM + 0.35)),
      pitch: resolvedPitch,
      bearing: resolvedBearing,
      padding: cameraPadding,
      easing: "fly",
      duration: 520,
    });
  };

  const selectFeaturePlace = (placeId?: string) => {
    if (!placeId) {
      return;
    }
    const place = placeById.get(placeId);
    if (place) {
      setInternalSelectedPlaceId(placeId);
      onSelectPlace?.(place);
    }
  };

  return (
    <View
      style={[styles.container, frame ? { paddingTop: frame.top, paddingHorizontal: frame.side } : undefined]}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width > 0 && height > 0) {
          setMapLayout((current) => (current.width === width && current.height === height ? current : { width, height }));
        }
      }}
      onTouchStart={onGestureStart}
      onTouchEnd={onGestureEnd}
      onTouchCancel={onGestureEnd}
    >
      <MapLibreMap
        ref={mapRef}
        style={styles.map}
        mapStyle={mapStyle.style}
        logo={false}
        onPress={handleMapPress}
        onDidFinishLoadingMap={emitCurrentViewport}
        onRegionDidChange={(event: NativeSyntheticEvent<ViewStateChangeEvent>) => emitViewportChange(event.nativeEvent)}
      >
        <Camera ref={cameraRef} initialViewState={initialViewState} minZoom={MAP_MIN_ZOOM} maxZoom={MAP_MAX_ZOOM} />
        {!mini && center ? <UserLocation animated heading /> : null}
        {mini && center ? (
          <Marker id="selected-location" lngLat={[center.longitude, center.latitude]}>
            <PlacePin />
          </Marker>
        ) : null}
        <GeoJSONSource id="places-source" data={placesGeoJson} onPress={onShapePress}>
          <Layer
            id="place-cluster-halo-layer"
            type="circle"
            filter={["==", "kind", "cluster"]}
            layout={{ visibility: nativePlaceLayerVisibility }}
            paint={{
              "circle-radius": ["step", ["get", "count"], 36, 8, 48, 25, 62, 80, 78],
              "circle-color": [
                "step",
                ["get", "count"],
                colors.clusterLow,
                8,
                colors.clusterMid,
                25,
                colors.warning,
                80,
                colors.clusterHigh,
              ],
              "circle-opacity": 0.24,
              "circle-blur": 0.45,
            }}
          />
          <Layer
            id="place-clusters-layer"
            type="circle"
            filter={["==", "kind", "cluster"]}
            layout={{ visibility: nativePlaceLayerVisibility }}
            paint={{
              "circle-radius": ["step", ["get", "count"], 19, 8, 24, 25, 30, 80, 36],
              "circle-color": [
                "step",
                ["get", "count"],
                colors.clusterLow,
                8,
                colors.clusterMid,
                25,
                colors.warning,
                80,
                colors.clusterHigh,
              ],
              "circle-opacity": 0.92,
              "circle-stroke-width": 2,
              "circle-stroke-color": colors.surface,
            }}
          />
          <Layer
            id="place-cluster-count-layer"
            type="symbol"
            filter={["==", "kind", "cluster"]}
            layout={{
              visibility: nativePlaceLayerVisibility,
              "text-field": ["get", "countLabel"],
              "text-size": ["step", ["get", "count"], 12, 25, 13, 80, 14],
              "text-font": ["Open Sans Semibold"],
            }}
            paint={{
              "text-color": colors.surface,
            }}
          />
          <Layer
            id="places-layer"
            type="circle"
            filter={["==", "kind", "place"]}
            layout={{ visibility: nativePlaceLayerVisibility }}
            paint={{
              "circle-radius": 10,
              "circle-color": colors.primary,
              "circle-stroke-width": 2,
              "circle-stroke-color": colors.surface,
            }}
          />
        </GeoJSONSource>
        {markerFeatures.map((feature) => {
          const [longitude, latitude] = feature.geometry.coordinates;
          if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) {
            return null;
          }
          if (feature.properties.kind === "cluster") {
            const count = feature.properties.count ?? 0;
            return (
              <Marker
                key={String(feature.id)}
                id={String(feature.id)}
                lngLat={[longitude, latitude]}
                onPress={() => focusCluster(feature.geometry.coordinates)}
              >
                <View
                  style={[
                    styles.clusterMarker,
                    {
                      borderColor: getClusterColor(count, colors),
                      backgroundColor: getClusterSoftColor(count, colors),
                      shadowColor: colors.shadow,
                    },
                  ]}
                >
                  <View style={[styles.clusterOrbit, { borderColor: getClusterColor(count, colors) }]} />
                  <View style={[styles.clusterCore, { backgroundColor: getClusterColor(count, colors), borderColor: colors.surface }]}>
                    <Text style={[styles.clusterText, { color: colors.surface }]}>{feature.properties.countLabel}</Text>
                  </View>
                  <View style={[styles.clusterSpark, styles.clusterSparkTop, { backgroundColor: getClusterColor(count, colors) }]} />
                  <View style={[styles.clusterSpark, styles.clusterSparkBottom, { backgroundColor: getClusterColor(count, colors) }]} />
                </View>
              </Marker>
            );
          }
          return (
            <Marker
              key={feature.properties.id}
              id={feature.properties.id}
              lngLat={[longitude, latitude]}
              onPress={() => selectFeaturePlace(feature.properties.id)}
            >
              <PlacePin accessibilityLabel={feature.properties.name} />
            </Marker>
          );
        })}
      </MapLibreMap>
      {!mini && activePlace ? (
        <View pointerEvents="box-none" style={[styles.popupLayer, { bottom: popupBottomOffset }]}>
          <PlacePopup distance={activePlaceDistance} place={activePlace} onDetails={() => onDetails?.(activePlace)} />
        </View>
      ) : null}
    </View>
  );
}

function buildPlaceFeatureCollection(
  places: Place[],
  options: {
    bounds?: MapViewport["bounds"];
    layout: { width: number; height: number };
    shouldCluster: boolean;
    zoom: number;
  }
): GeoJSON.FeatureCollection<GeoJSON.Point, PlaceFeatureProperties> {
  const validPlaces = dedupePlacesById(places).filter(
    (place) => Number.isFinite(place.location.latitude) && Number.isFinite(place.location.longitude)
  );
  const features: GeoJSON.Feature<GeoJSON.Point, PlaceFeatureProperties>[] = options.shouldCluster
    ? buildClusteredPlaceFeatures(validPlaces, options)
    : validPlaces.map(placeToFeature);
  return {
    type: "FeatureCollection" as const,
    features,
  };
}

function buildClusteredPlaceFeatures(
  places: Place[],
  options: {
    bounds?: MapViewport["bounds"];
    layout: { width: number; height: number };
    zoom: number;
  }
): GeoJSON.Feature<GeoJSON.Point, PlaceFeatureProperties>[] {
  if (!options.bounds || options.layout.width <= 0 || options.layout.height <= 0) {
    return places.map(placeToFeature);
  }

  const radius = getClusterCollisionDistance(options.zoom);
  const radiusSquared = radius * radius;
  const projectedPlaces = places
    .map((place) => ({
      place,
      screen: projectToScreenPixels(
        place.location.longitude,
        place.location.latitude,
        options.bounds as MapViewport["bounds"],
        options.layout
      ),
    }))
    .filter((projected) => projected.screen);
  const parent = projectedPlaces.map((_, index) => index);
  const cells = new Map<string, number[]>();

  projectedPlaces.forEach((projected, index) => {
    const screen = projected.screen as { x: number; y: number };
    const cellX = Math.floor(screen.x / radius);
    const cellY = Math.floor(screen.y / radius);
    for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
      for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
        const nearby = cells.get(`${cellX + offsetX}:${cellY + offsetY}`);
        if (!nearby) {
          continue;
        }
        nearby.forEach((nearbyIndex) => {
          const candidate = projectedPlaces[nearbyIndex];
          const candidateScreen = candidate.screen as { x: number; y: number };
          const dx = screen.x - candidateScreen.x;
          const dy = screen.y - candidateScreen.y;
          if (dx * dx + dy * dy <= radiusSquared) {
            unionCluster(parent, index, nearbyIndex);
          }
        });
      }
    }
    const key = `${cellX}:${cellY}`;
    const bucket = cells.get(key);
    if (bucket) {
      bucket.push(index);
    } else {
      cells.set(key, [index]);
    }
  });

  const groups = new Map<
    number,
    {
      places: Place[];
      longitudeSum: number;
      latitudeSum: number;
    }
  >();

  projectedPlaces.forEach(({ place }, index) => {
    const root = findClusterRoot(parent, index);
    const group = groups.get(root);
    if (group) {
      group.places.push(place);
      group.longitudeSum += place.location.longitude;
      group.latitudeSum += place.location.latitude;
    } else {
      groups.set(root, {
        places: [place],
        longitudeSum: place.location.longitude,
        latitudeSum: place.location.latitude,
      });
    }
  });

  return Array.from(groups.values()).flatMap<GeoJSON.Feature<GeoJSON.Point, PlaceFeatureProperties>>((group) => {
    if (group.places.length < 2) {
      return [placeToFeature(group.places[0])];
    }
    const count = group.places.length;
    const clusterId = group.places
      .map((place) => place.id)
      .sort()
      .slice(0, 4)
      .join("-");
    return [
      {
        type: "Feature" as const,
        id: `cluster-${clusterId}-${count}`,
        properties: {
          kind: "cluster" as const,
          count,
          countLabel: formatClusterCount(count),
        },
        geometry: {
          type: "Point" as const,
          coordinates: [group.longitudeSum / count, group.latitudeSum / count],
        },
      },
    ];
  });
}

function placeToFeature(place: Place) {
  return {
    type: "Feature" as const,
    id: place.id,
    properties: {
      kind: "place" as const,
      id: place.id,
      name: place.name ?? "",
    },
    geometry: {
      type: "Point" as const,
      coordinates: [place.location.longitude, place.location.latitude],
    },
  } satisfies GeoJSON.Feature<GeoJSON.Point, PlaceFeatureProperties>;
}

function getClusterCollisionDistance(zoom: number) {
  const zoomPercent = Math.max(0, Math.min(100, ((zoom - MAP_MIN_ZOOM) / (MAP_MAX_ZOOM - MAP_MIN_ZOOM)) * 100));
  const zoomOutProgress = Math.max(0, Math.min(1, (PLACE_CLUSTER_START_PERCENT - zoomPercent) / PLACE_CLUSTER_START_PERCENT));
  const drawnDiameter = PLACE_PIN_DIAMETER + (CLUSTER_MARKER_DIAMETER - PLACE_PIN_DIAMETER) * zoomOutProgress;
  return Math.max(18, drawnDiameter * 0.82);
}

function projectToScreenPixels(
  longitude: number,
  latitude: number,
  bounds: MapViewport["bounds"],
  layout: { width: number; height: number }
) {
  const west = longitudeToMercatorX(bounds.west);
  let east = longitudeToMercatorX(bounds.east);
  if (east <= west) {
    east += 1;
  }
  const north = latitudeToMercatorY(bounds.north);
  const south = latitudeToMercatorY(bounds.south);
  const width = east - west;
  const height = south - north;
  if (width <= 0 || height <= 0) {
    return undefined;
  }

  let x = longitudeToMercatorX(longitude);
  if (x < west) {
    x += 1;
  }
  const y = latitudeToMercatorY(latitude);
  return {
    x: ((x - west) / width) * layout.width,
    y: ((y - north) / height) * layout.height,
  };
}

function longitudeToMercatorX(longitude: number) {
  return (longitude + 180) / 360;
}

function latitudeToMercatorY(latitude: number) {
  const sinLatitude = Math.sin((Math.max(-85.05112878, Math.min(85.05112878, latitude)) * Math.PI) / 180);
  return 0.5 - Math.log((1 + sinLatitude) / (1 - sinLatitude)) / (4 * Math.PI);
}

function findClusterRoot(parent: number[], index: number): number {
  if (parent[index] !== index) {
    parent[index] = findClusterRoot(parent, parent[index]);
  }
  return parent[index];
}

function unionCluster(parent: number[], first: number, second: number) {
  const firstRoot = findClusterRoot(parent, first);
  const secondRoot = findClusterRoot(parent, second);
  if (firstRoot !== secondRoot) {
    parent[secondRoot] = firstRoot;
  }
}

function formatClusterCount(count: number) {
  if (count >= 1000) {
    return `${Math.floor(count / 100) / 10}k`;
  }
  return String(count);
}

function dedupePlacesById(places: Place[]) {
  const byId = new Map<string, Place>();
  for (const place of places) {
    if (!byId.has(place.id)) {
      byId.set(place.id, place);
    }
  }
  return Array.from(byId.values());
}

function getClusterColor(count: number, colors: ReturnType<typeof useTheme>["colors"]) {
  if (count >= 80) return colors.clusterHigh;
  if (count >= 25) return colors.warning;
  if (count >= 8) return colors.clusterMid;
  return colors.clusterLow;
}

function getClusterSoftColor(count: number, colors: ReturnType<typeof useTheme>["colors"]) {
  if (count >= 80) return colors.dangerSoft;
  if (count >= 25) return colors.warningSoft;
  if (count >= 8) return colors.warningSoft;
  return colors.successSoft;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: "hidden",
  },
  map: {
    flex: 1,
  },
  popupLayer: {
    position: "absolute",
    left: 16,
    right: 16,
    alignItems: "center",
  },
  clusterMarker: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  clusterOrbit: {
    position: "absolute",
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    opacity: 0.55,
  },
  clusterCore: {
    minWidth: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 7,
  },
  clusterSpark: {
    position: "absolute",
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  clusterSparkTop: {
    top: 7,
    right: 13,
  },
  clusterSparkBottom: {
    left: 11,
    bottom: 9,
  },
  clusterText: {
    fontSize: 13,
    fontWeight: "800",
  },
});
