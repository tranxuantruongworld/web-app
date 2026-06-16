import { useState, useCallback, useEffect, useMemo } from 'react';
import { Source, Layer, Popup, Marker, useMap } from 'react-map-gl/maplibre';
import type maplibregl from 'maplibre-gl';
import * as h3 from 'h3-js';
import { useDriverStore } from '@/stores/driver-store';
import type { DriverData } from '@/data/static-dataset';
import { useStaticDataLayers } from '@/hooks/use-static-data-layers';
import { useActiveAlgorithm } from '@/hooks/use-active-algorithm';
import { ArrowUp, MapPin } from 'lucide-react';
import type { CoordinatedHexRecommendation } from '@/components/driver-recommend/algorithms/cmsr';

interface HexPopupData {
  lng: number;
  lat: number;
  hex_id: string;
  opportunity_score: number;
  demand_car: number;
  supply_car: number;
  capacity_car: number;
  weather: string;
}

const WEATHER_EMOJI: Record<string, string> = {
  sunny: '☀️',
  light_rain: '🌦️',
  heavy_rain: '🌧️',
};

export function StaticMapLayers() {
  const { current: map } = useMap();
  const selectedDriver = useDriverStore((state) => state.selectedDriver);
  const setSelectedDriver = useDriverStore((state) => state.setSelectedDriver);
  const staticDataset = useDriverStore((state) => state.staticDataset);

  const [hexPopup, setHexPopup] = useState<HexPopupData | null>(null);

  // Thuật toán đang hoạt động (lấy từ hook để nhận diện config mới)
  const algorithm = useActiveAlgorithm();

  /**
   * Tính recommendation cho selectedDriver thông qua thuật toán.
   * Nếu driver không đủ điều kiện theo getEligibleDrivers → null → không vẽ route.
   * Đảm bảo đường đi trên map 100% nhất quán với kết quả của thuật toán.
   */
  const activeRecommendation = useMemo(() => {
    if (!selectedDriver) return null;
    const eligible = algorithm.getEligibleDrivers([selectedDriver]);
    if (eligible.length === 0) return null;
    const recs = algorithm.buildRecommendations(
      [selectedDriver],
      staticDataset.hexes
    );
    return recs[0] ?? null;
  }, [selectedDriver, algorithm, staticDataset.hexes]);

  const { hexGeoJson, driversGeoJson, routeGeoJson } = useStaticDataLayers(
    staticDataset,
    selectedDriver,
    activeRecommendation
  );

  /**
   * GeoJSON for target hex polygon highlight — the hex the algorithm recommends.
   * Shown as an outline on top of the normal hex grid.
   */
  const targetHexGeoJson = useMemo(() => {
    if (!activeRecommendation) return null;
    const boundary = h3.cellToBoundary(activeRecommendation.targetHex.hex_id);
    const coords: [number, number][] = boundary.map(
      ([lat, lng]) => [lng, lat] as [number, number]
    );
    coords.push(coords[0]!);
    return {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          geometry: { type: 'Polygon' as const, coordinates: [coords] },
          properties: {},
        },
      ],
    };
  }, [activeRecommendation]);

  /**
   * Start and End coordinates + bearing.
   */
  const routeEndpoints = useMemo(() => {
    if (!activeRecommendation) return null;
    const driver = activeRecommendation.driver;
    const start = driver.coordinates as [number, number];

    const route = (activeRecommendation as CoordinatedHexRecommendation).route;

    // The destination of the entire route is the last hex in the route if it exists,
    // otherwise it defaults to the targetHex.
    const endHexId =
      route && route.length > 0
        ? route[route.length - 1]!
        : activeRecommendation.targetHex.hex_id;

    const [eLat, eLng] = h3.cellToLatLng(endHexId);
    const end: [number, number] = [eLng, eLat];

    // Bearing target: if route exists and has at least one element,
    // the driver should point towards the first step in the route.
    let bearingTargetLng = eLng;
    let bearingTargetLat = eLat;
    if (route && route.length > 0) {
      const [firstLat, firstLng] = h3.cellToLatLng(route[0]!);
      bearingTargetLng = firstLng;
      bearingTargetLat = firstLat;
    }

    const [startLng, startLat] = start;

    const startLatRad = (startLat * Math.PI) / 180;
    const endLatRad = (bearingTargetLat * Math.PI) / 180;
    const dLngRad = ((bearingTargetLng - startLng) * Math.PI) / 180;

    const y = Math.sin(dLngRad) * Math.cos(endLatRad);
    const x =
      Math.cos(startLatRad) * Math.sin(endLatRad) -
      Math.sin(startLatRad) * Math.cos(endLatRad) * Math.cos(dLngRad);

    const b = (Math.atan2(y, x) * 180) / Math.PI;
    const bearing = (b + 360) % 360;

    // Calculate intermediate waypoints
    const waypoints: { coordinates: [number, number]; label: string }[] = [];
    if (route && route.length > 1) {
      for (let i = 0; i < route.length - 1; i++) {
        const [lat, lng] = h3.cellToLatLng(route[i]!);
        waypoints.push({
          coordinates: [lng, lat],
          label: `${i + 1}`,
        });
      }
    }

    return {
      start,
      end,
      bearing,
      waypoints,
    };
  }, [activeRecommendation]);

  const handleHexClick = useCallback((event: maplibregl.MapLayerMouseEvent) => {
    const feature = event.features?.[0];
    if (!feature) return;

    const props = feature.properties as {
      hex_id: string;
      opportunity_score: number;
      demand_car: number;
      supply_car: number;
      capacity_car: number;
      weather: string;
    };

    setHexPopup({
      lng: event.lngLat.lng,
      lat: event.lngLat.lat,
      hex_id: props.hex_id,
      opportunity_score: props.opportunity_score,
      demand_car: props.demand_car,
      supply_car: props.supply_car,
      capacity_car: props.capacity_car,
      weather: props.weather,
    });
  }, []);

  const handleDriverClick = useCallback(
    (event: maplibregl.MapLayerMouseEvent) => {
      const feature = event.features?.[0];
      if (!feature) return;

      const props = feature.properties as { driver_id: string };
      const driver: DriverData | undefined = staticDataset.drivers.find(
        (d) => d.driver_id === props.driver_id
      );
      if (driver) {
        setSelectedDriver(driver);
        setHexPopup(null);
      }
    },
    [setSelectedDriver, staticDataset.drivers]
  );

  // Register native MapLibre event handlers so clicks on our layers are handled
  // independently of the parent Map component's generic onClick.
  useEffect(() => {
    if (!map) return;
    const nativeMap = map.getMap();

    nativeMap.on('click', 'static-hex-hit', handleHexClick);
    nativeMap.on('click', 'static-driver-circles', handleDriverClick);

    const setCursorPointer = () => {
      nativeMap.getCanvas().style.cursor = 'pointer';
    };
    const resetCursor = () => {
      nativeMap.getCanvas().style.cursor = '';
    };

    nativeMap.on('mouseenter', 'static-hex-hit', setCursorPointer);
    nativeMap.on('mouseleave', 'static-hex-hit', resetCursor);
    nativeMap.on('mouseenter', 'static-driver-circles', setCursorPointer);
    nativeMap.on('mouseleave', 'static-driver-circles', resetCursor);

    return () => {
      nativeMap.off('click', 'static-hex-hit', handleHexClick);
      nativeMap.off('click', 'static-driver-circles', handleDriverClick);
      nativeMap.off('mouseenter', 'static-hex-hit', setCursorPointer);
      nativeMap.off('mouseleave', 'static-hex-hit', resetCursor);
      nativeMap.off('mouseenter', 'static-driver-circles', setCursorPointer);
      nativeMap.off('mouseleave', 'static-driver-circles', resetCursor);
    };
  }, [map, handleHexClick, handleDriverClick]);

  return (
    <>
      {/* ── Hexagon Grid Layer ── */}
      <Source id="static-hexes" type="geojson" data={hexGeoJson}>
        <Layer
          id="static-hex-fill"
          type="fill"
          paint={{
            'fill-color': [
              'interpolate',
              ['linear'],
              ['get', 'opportunity_score'],
              0,
              '#22c55e',
              50,
              '#eab308',
              75,
              '#ef4444',
              100,
              '#dc2626',
            ],
            'fill-opacity': 0.45,
          }}
        />
        <Layer
          id="static-hex-outline"
          type="line"
          paint={{
            'line-color': '#94a3b8',
            'line-width': 1,
            'line-opacity': 0.6,
          }}
        />
        {/* Transparent hit-target for clicks */}
        <Layer
          id="static-hex-hit"
          type="fill"
          paint={{
            'fill-color': '#000000',
            'fill-opacity': 0,
          }}
        />
      </Source>

      {/* ── Driver Marker Layer ── */}
      <Source id="static-drivers" type="geojson" data={driversGeoJson}>
        <Layer
          id="static-driver-circles"
          type="circle"
          paint={{
            'circle-color': [
              'match',
              ['get', 'status'],
              'ONLINE',
              '#10b981',
              'IN_TRIP',
              '#3b82f6',
              /* OFFLINE → */ '#64748b',
            ],
            'circle-radius': [
              'case',
              ['==', ['get', 'driver_id'], selectedDriver?.driver_id ?? ''],
              10,
              7,
            ],
            'circle-stroke-color': [
              'case',
              ['==', ['get', 'driver_id'], selectedDriver?.driver_id ?? ''],
              '#ffffff',
              '#1e293b',
            ],
            'circle-stroke-width': [
              'case',
              ['==', ['get', 'driver_id'], selectedDriver?.driver_id ?? ''],
              3,
              1.5,
            ],
          }}
        />
        {/* l10m_order label above each driver dot */}
        <Layer
          id="static-driver-l10m-label"
          type="symbol"
          layout={{
            'text-field': ['to-string', ['get', 'l10m_order']],
            'text-size': 9,
            'text-offset': [0, -1.4],
            'text-anchor': 'bottom',
            'text-allow-overlap': true,
          }}
          paint={{
            'text-color': '#f1f5f9',
            'text-halo-color': '#0f172a',
            'text-halo-width': 1.2,
          }}
        />
      </Source>

      {/* ── Target hex highlight ── */}
      {targetHexGeoJson && (
        <Source id="static-target-hex" type="geojson" data={targetHexGeoJson}>
          {/* Filled glow */}
          <Layer
            id="static-target-hex-fill"
            type="fill"
            paint={{
              'fill-color': '#f97316',
              'fill-opacity': 0.18,
            }}
          />
          {/* Animated-look border */}
          <Layer
            id="static-target-hex-outline"
            type="line"
            paint={{
              'line-color': '#f97316',
              'line-width': 2.5,
              'line-opacity': 0.95,
              'line-dasharray': [3, 2],
            }}
          />
        </Source>
      )}

      {/* ── Route line: driver → target hex ── */}
      {routeGeoJson && (
        <Source id="static-route" type="geojson" data={routeGeoJson}>
          {/* Soft glow behind the line */}
          <Layer
            id="static-route-glow"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': '#06b6d4', // Cyan glow
              'line-width': 12,
              'line-opacity': 0.25,
              'line-blur': 5,
            }}
          />
          {/* White outline background to pop on all maps */}
          <Layer
            id="static-route-bg"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': '#ffffff',
              'line-width': 5.5,
              'line-opacity': 0.9,
            }}
          />
          {/* Dashed main line */}
          <Layer
            id="static-route-line"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': '#0ea5e9', // Sky blue main line
              'line-width': 3.5,
              'line-dasharray': [3, 2],
              'line-opacity': 1.0,
            }}
          />
        </Source>
      )}

      {/* ── Start / End endpoint markers ── */}
      {routeEndpoints && (
        <>
          {/* Start Point Marker (Driver) */}
          <Marker
            longitude={routeEndpoints.start[0]}
            latitude={routeEndpoints.start[1]}
            anchor="center"
          >
            <div className="relative flex items-center justify-center">
              {/* Outer pulsing ring */}
              <span className="absolute inline-flex h-8 w-8 animate-ping rounded-full bg-cyan-400 opacity-40"></span>
              {/* Circle container */}
              <div
                className="relative flex h-7 w-7 items-center justify-center rounded-full bg-cyan-500 text-white shadow-md border-2 border-white transition-transform duration-200"
                style={{ transform: `rotate(${routeEndpoints.bearing}deg)` }}
                title="Điểm đầu (Tài xế)"
              >
                <ArrowUp className="w-4 h-4 fill-white stroke-[2.5]" />
              </div>
            </div>
          </Marker>

          {/* Waypoint Markers (Intermediate Hexes) */}
          {routeEndpoints.waypoints?.map((wp, index) => (
            <Marker
              key={`wp-${index}`}
              longitude={wp.coordinates[0]}
              latitude={wp.coordinates[1]}
              anchor="center"
            >
              <div className="relative flex items-center justify-center animate-fade-in">
                {/* Subtle pulsing indicator ring */}
                <span className="absolute inline-flex h-6 w-6 animate-pulse rounded-full bg-amber-400 opacity-40"></span>
                {/* Waypoint circle container */}
                <div
                  className="relative flex h-6 w-6 items-center justify-center rounded-full bg-amber-500 text-white font-bold text-xs shadow-md border-2 border-white"
                  title={`Điểm dừng ${wp.label}`}
                >
                  {wp.label}
                </div>
              </div>
            </Marker>
          ))}

          {/* End Point Marker (Target Hex) */}
          <Marker
            longitude={routeEndpoints.end[0]}
            latitude={routeEndpoints.end[1]}
            anchor="center"
          >
            <div className="relative flex items-center justify-center">
              {/* Pulsing indicator ring */}
              <span className="absolute inline-flex h-8 w-8 animate-ping rounded-full bg-rose-400 opacity-55"></span>
              {/* Destination Pin */}
              <div
                className="relative flex h-7 w-7 items-center justify-center rounded-full bg-rose-500 text-white shadow-lg border-2 border-white"
                title="Điểm cuối (Hex được đề xuất)"
              >
                <MapPin className="w-4 h-4 fill-rose-100 text-rose-600 stroke-[2.5]" />
              </div>
            </div>
          </Marker>
        </>
      )}

      {/* ── Hex Info Popup ── */}
      {hexPopup && (
        <Popup
          longitude={hexPopup.lng}
          latitude={hexPopup.lat}
          closeButton={true}
          closeOnClick={false}
          onClose={() => setHexPopup(null)}
          maxWidth="280px"
          anchor="bottom"
        >
          <div className="p-1 text-xs font-mono">
            <p className="font-bold text-sm text-slate-100 mb-2 truncate">
              {hexPopup.hex_id.slice(0, 16)}…
            </p>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-300">
              <span className="text-slate-400">Score</span>
              <span
                className={
                  hexPopup.opportunity_score >= 75
                    ? 'text-red-400 font-bold'
                    : hexPopup.opportunity_score >= 50
                      ? 'text-yellow-400 font-bold'
                      : 'text-green-400 font-bold'
                }
              >
                {hexPopup.opportunity_score}/100
              </span>
              <span className="text-slate-400">Demand</span>
              <span>{hexPopup.demand_car}</span>
              <span className="text-slate-400">Supply</span>
              <span>{hexPopup.supply_car}</span>
              <span className="text-slate-400">Capacity</span>
              <span>{hexPopup.capacity_car}</span>
              <span className="text-slate-400">Weather</span>
              <span>
                {WEATHER_EMOJI[hexPopup.weather] ?? '?'} {hexPopup.weather}
              </span>
            </div>
          </div>
        </Popup>
      )}
    </>
  );
}
