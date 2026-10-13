import {
  Camera,
  Map as MapLibreMap,
  type MapRef,
  Marker,
  PressEvent,
  PressEventWithFeatures,
  UserLocation,
  useCurrentPosition,
  type CameraRef,
  GeoJSONSource,
  Layer,
  type ViewState,
  type ViewStateChangeEvent,
} from "@maplibre/maplibre-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NativeSyntheticEvent, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Place, PlaceLocation } from "../../types/place";
import { getMapStyle, MapStyleId } from "../../services/mapStyles";
import { distanceMeters } from "../../services/location";
import { useTheme } from "../../theme";
import { ClusterPin, PlacePin } from "./PlacePin";
import { getClusterPinHeight, getPlacePinDiameter } from "./pinSizing";
import { PlacePopup } from "./PlacePopup";
import { getPinnedLocation } from "../../services/manualPlaces";

type LocalScoutMapProps = {
  places?: Place[];
  center?: PlaceLocation;
  /** Camera target independent of the selected pin, used by manual location pickers. */
  cameraCenter?: PlaceLocation;
  distanceOrigin?: PlaceLocation;
  selectedPlaceId?: string;
  onSelectPlace?: (place: Place) => void;
  onDismissPlace?: () => void;
  onDetails?: (place: Place) => void;
  onLocationChange?: (location: PlaceLocation) => void;
  onAddPinnedPlace?: (location: PlaceLocation) => void;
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
const INITIAL_PLACE_MARKER_LIMIT = 200;

type PlaceFeatureProperties = {
  kind: "place" | "cluster";
  id?: string;
  name?: string;
  category?: string;
  count?: number;
  countLabel?: string;
};

export function LocalScoutMap({
  places = [],
  center,
  cameraCenter,
  distanceOrigin,
  selectedPlaceId,
  onSelectPlace,
  onDismissPlace,
  onDetails,
  onLocationChange,
  onAddPinnedPlace,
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
  const mapCenter = cameraCenter ?? center ?? (mini ? places[0]?.location : undefined) ?? DEFAULT_CENTER;
  const mapStyle = getMapStyle(styleId);
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [internalSelectedPlaceId, setInternalSelectedPlaceId] = useState<string | undefined>();
  const [pendingPin, setPendingPin] = useState<PlaceLocation>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [bearingOverride, setBearingOverride] = useState<{ styleId: MapStyleId; bearing: number } | undefined>();
  const [mapLayout, setMapLayout] = useState({ width: 0, height: 0 });
  const [mapLoadRevision, setMapLoadRevision] = useState(0);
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
  const [pinZoom, setPinZoom] = useState(resolvedZoom);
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
    if (mini) return [];
    const features = placesGeoJson.features.slice(0, MAX_RENDERED_PLACE_MARKERS);
    if (
      activePlace &&
      Number.isFinite(activePlace.location.latitude) &&
      Number.isFinite(activePlace.location.longitude) &&
      !features.some((feature) => feature.properties.id === activePlace.id)
    ) {
      return [...features.slice(0, MAX_RENDERED_PLACE_MARKERS - 1), placeToFeature(activePlace)];
    }
    return features;
  }, [activePlace, mini, placesGeoJson.features]);

  const emitViewportChange = useCallback(
    (viewState: Pick<ViewState, "bounds" | "zoom">) => {
      const [west, south, east, north] = viewState.bounds;
      if (![west, south, east, north, viewState.zoom].every(Number.isFinite)) {
        return;
      }
      setViewportZoom(viewState.zoom);
      setPinZoom((current) =>
        getPlacePinDiameter(current) === getPlacePinDiameter(viewState.zoom) &&
        getClusterPinHeight(current) === getClusterPinHeight(viewState.zoom)
          ? current
          : viewState.zoom
      );
      setViewportBounds({ west, south, east, north });
      onViewportChange?.({
        bounds: { west, south, east, north },
        zoom: viewState.zoom,
      });
    },
    [onViewportChange]
  );

  const updatePinZoom = useCallback((event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
    const zoom = event.nativeEvent.zoom;
    if (!Number.isFinite(zoom)) {
      return;
    }
    setPinZoom((current) =>
      getPlacePinDiameter(current) === getPlacePinDiameter(zoom) && getClusterPinHeight(current) === getClusterPinHeight(zoom)
        ? current
        : zoom
    );
  }, []);

  const emitCurrentViewport = useCallback(() => {
    if (!onViewportChange) {
      return;
    }
    mapRef.current
      ?.getViewState()
      .then(emitViewportChange)
      .catch(() => undefined);
  }, [emitViewportChange, onViewportChange]);

  const cameraCenterLatitude = (cameraCenter ?? center)?.latitude;
  const cameraCenterLongitude = (cameraCenter ?? center)?.longitude;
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
    mapLoadRevision,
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
    setPendingPin(undefined);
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
      setPendingPin(undefined);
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
      setPendingPin(undefined);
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
        onLongPress={onAddPinnedPlace && !mini ? (event) => {
          const pinnedLocation = getPinnedLocation(event.nativeEvent.lngLat);
          if (!pinnedLocation) return;
          setInternalSelectedPlaceId(undefined);
          onDismissPlace?.();
          setPendingPin(pinnedLocation);
        } : undefined}
        onRegionIsChanging={updatePinZoom}
        onDidFinishLoadingMap={() => {
          setMapLoadRevision((revision) => revision + 1);
          emitCurrentViewport();
        }}
        onRegionDidChange={(event: NativeSyntheticEvent<ViewStateChangeEvent>) => emitViewportChange(event.nativeEvent)}
      >
        <Camera ref={cameraRef} initialViewState={initialViewState} minZoom={MAP_MIN_ZOOM} maxZoom={MAP_MAX_ZOOM} />
        {!mini ? <SelfLocationIndicator /> : null}
        {!mini && pendingPin ? (
          <Marker
            id="manual-place-pin"
            lngLat={[pendingPin.longitude, pendingPin.latitude]}
            anchor="bottom"
            accessibilityRole="button"
            accessibilityLabel={t("add.addPinnedPlace")}
            onPress={(event) => {
              event.stopPropagation();
              onAddPinnedPlace?.(pendingPin);
              setPendingPin(undefined);
            }}
          >
            <View style={{ alignItems: "center", gap: 4 }}>
              <View
                pointerEvents="none"
                style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 2, alignItems: "center", justifyContent: "center" }}
              >
                <Text style={{ color: colors.primary, fontSize: 28, lineHeight: 32 }}>+</Text>
              </View>
              <PlacePin zoom={pinZoom} />
            </View>
          </Marker>
        ) : null}
        {mini && center ? (
          <Marker id="selected-location" lngLat={[center.longitude, center.latitude]} anchor="bottom">
            <PlacePin zoom={pinZoom} />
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
                <ClusterPin
                  accessibilityLabel={t("directory.placeCount", { count })}
                  countLabel={feature.properties.countLabel ?? String(count)}
                  zoom={pinZoom}
                />
              </Marker>
            );
          }
          return (
            <Marker
              key={feature.properties.id}
              id={feature.properties.id}
              lngLat={[longitude, latitude]}
              onPress={() => selectFeaturePlace(feature.properties.id)}
              anchor="bottom"
            >
              <PlacePin
                accessibilityLabel={feature.properties.name}
                category={feature.properties.category || "store"}
                selected={feature.properties.id === activePlaceId}
                zoom={pinZoom}
              />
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

function SelfLocationIndicator() {
  const position = useCurrentPosition();
  const heading = position?.coords.heading;

  // Keep custom layers inside the live source so they mount only after a GPS fix.
  // UserLocation also registers the built-in heading image when heading is enabled.
  // The source filters null children before cloning them. Explicit keys keep a
  // heading update from reusing another layer whose native ID cannot change.
  return (
    <UserLocation animated heading>
      <Layer
        key="self-location-halo"
        id="self-location-halo"
        type="circle"
        paint={{
          "circle-radius": 18,
          "circle-color": "#1565C0",
          "circle-opacity": 0.2,
          "circle-pitch-alignment": "viewport",
        }}
      />
      {typeof heading === "number" && Number.isFinite(heading) && heading >= 0 ? (
        <Layer
          key="self-location-heading"
          id="self-location-heading"
          type="symbol"
          layout={{
            "icon-image": "mlrn-user-location-puck-heading",
            "icon-allow-overlap": true,
            "icon-pitch-alignment": "map",
            "icon-rotation-alignment": "map",
            "icon-rotate": heading,
          }}
        />
      ) : null}
      <Layer
        key="self-location-outline"
        id="self-location-outline"
        type="circle"
        paint={{
          "circle-radius": 12,
          "circle-color": "#FFFFFF",
          "circle-stroke-width": 2,
          "circle-stroke-color": "#0D47A1",
          "circle-pitch-alignment": "viewport",
        }}
      />
      <Layer
        key="self-location-dot"
        id="self-location-dot"
        type="circle"
        paint={{
          "circle-radius": 8,
          "circle-color": "#1565C0",
          "circle-pitch-alignment": "viewport",
        }}
      />
    </UserLocation>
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
    // The map has not reported its viewport yet. Keep the first frame cheap;
    // the viewport callback replaces this preview with clustered places.
    return places.slice(0, INITIAL_PLACE_MARKER_LIMIT).map(placeToFeature);
  }

  const initialRadius = getClusterCollisionDistance(options.zoom);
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
    .filter((projected) => {
      const screen = projected.screen;
      return Boolean(
        screen &&
        screen.x >= -initialRadius * 2 &&
        screen.x <= options.layout.width + initialRadius * 2 &&
        screen.y >= -initialRadius * 2 &&
        screen.y <= options.layout.height + initialRadius * 2
      );
    });

  // Grid grouping takes linear time even when thousands of places overlap.
  // Increase the cell size only when necessary to stay within the native
  // custom-marker budget, keeping every visible place represented by a pin
  // or cluster.
  let radius = initialRadius;
  let groups = groupProjectedPlaces(projectedPlaces, radius);
  while (groups.size > MAX_RENDERED_PLACE_MARKERS) {
    radius *= 1.5;
    groups = groupProjectedPlaces(projectedPlaces, radius);
  }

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

function groupProjectedPlaces(projectedPlaces: { place: Place; screen: { x: number; y: number } | undefined }[], radius: number) {
  const groups = new Map<string, { places: Place[]; longitudeSum: number; latitudeSum: number }>();
  for (const { place, screen } of projectedPlaces) {
    if (!screen) continue;
    const cell = `${Math.floor(screen.x / radius)}:${Math.floor(screen.y / radius)}`;
    const group = groups.get(cell);
    if (group) {
      group.places.push(place);
      group.longitudeSum += place.location.longitude;
      group.latitudeSum += place.location.latitude;
    } else {
      groups.set(cell, {
        places: [place],
        longitudeSum: place.location.longitude,
        latitudeSum: place.location.latitude,
      });
    }
  }
  return groups;
}

function placeToFeature(place: Place) {
  return {
    type: "Feature" as const,
    id: place.id,
    properties: {
      kind: "place" as const,
      id: place.id,
      name: place.name ?? "",
      category: place.categories[0],
    },
    geometry: {
      type: "Point" as const,
      coordinates: [place.location.longitude, place.location.latitude],
    },
  } satisfies GeoJSON.Feature<GeoJSON.Point, PlaceFeatureProperties>;
}

function getClusterCollisionDistance(zoom: number) {
  const zoomOutProgress = Math.max(0, Math.min(1, (PLACE_CLUSTER_MAX_ZOOM - zoom) / (PLACE_CLUSTER_MAX_ZOOM - MAP_MIN_ZOOM)));
  return 32 + 24 * zoomOutProgress;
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
});
