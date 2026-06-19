import { useState, useCallback, useEffect, useMemo } from 'react';
import { Source, Layer, Popup, Marker, useMap } from 'react-map-gl/maplibre';
import type maplibregl from 'maplibre-gl';
import * as h3 from 'h3-js';
import { useSimulationStore } from '@/stores/simulation-store';
import { ArrowUp, MapPin } from 'lucide-react';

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

export function SimulationMapLayers() {
  const { current: map } = useMap();
  const drivers = useSimulationStore((state) => state.drivers);
  const hexes = useSimulationStore((state) => state.hexes);
  const orders = useSimulationStore((state) => state.orders);
  const isABTestMode = useSimulationStore((state) => state.isABTestMode);

  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [hexPopup, setHexPopup] = useState<HexPopupData | null>(null);

  const selectedDriver = useMemo(() => {
    return drivers.find((d) => d.driver_id === selectedDriverId) || null;
  }, [drivers, selectedDriverId]);

  // GeoJSON for Hexagons
  const hexGeoJson = useMemo(() => {
    const features = hexes.map((hex) => {
      const boundary = h3.cellToBoundary(hex.hex_id);
      const coordinates = boundary.map(
        ([lat, lng]) => [lng, lat] as [number, number]
      );
      coordinates.push(coordinates[0]!); // close polygon
      return {
        type: 'Feature' as const,
        geometry: { type: 'Polygon' as const, coordinates: [coordinates] },
        properties: {
          hex_id: hex.hex_id,
          opportunity_score: hex.opportunity_score,
          demand_car: hex.demand_car,
          supply_car: hex.supply_car,
          capacity_car: hex.capacity_car,
          weather: hex.weather,
        },
      };
    });
    return { type: 'FeatureCollection' as const, features };
  }, [hexes]);

  // GeoJSON for Drivers
  const driversGeoJson = useMemo(() => {
    const features = drivers.map((driver) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: driver.coordinates },
      properties: {
        driver_id: driver.driver_id,
        name: driver.name,
        vehicle_type: driver.vehicle_type,
        current_hex: driver.current_hex,
        idle_duration: driver.idle_duration,
        status: driver.status,
        cohort: driver.cohort || 'CONTROL',
        l10m_order: driver.l10m_order,
      },
    }));
    return { type: 'FeatureCollection' as const, features };
  }, [drivers]);

  // GeoJSON for selected driver path / destination
  const routeGeoJson = useMemo(() => {
    if (!selectedDriver) return null;

    const coords: [number, number][] = [selectedDriver.coordinates];

    if (selectedDriver.status === 'IN_TRIP' && selectedDriver.active_order_id) {
      const order = orders.find(
        (o) => o.order_id === selectedDriver.active_order_id
      );
      if (order) {
        if (!selectedDriver.passenger_picked_up) {
          // Path to passenger pickup point
          coords.push(order.origin_coords);
        } else {
          // Path carrying passenger to destination
          coords.push(order.dest_coords);
        }
      }
    } else if (selectedDriver.active_rec_hex_id) {
      // Reposition route
      if (selectedDriver.route && selectedDriver.route.length > 0) {
        selectedDriver.route.forEach((hexId) => {
          const [lat, lng] = h3.cellToLatLng(hexId);
          coords.push([lng, lat]);
        });
      } else {
        const [lat, lng] = h3.cellToLatLng(selectedDriver.active_rec_hex_id);
        coords.push([lng, lat]);
      }
    }

    if (coords.length < 2) return null;

    return {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          geometry: { type: 'LineString' as const, coordinates: coords },
          properties: { driver_id: selectedDriver.driver_id },
        },
      ],
    };
  }, [selectedDriver, orders]);

  // Route endpoint details (bearing, start, end, waypoints)
  const routeEndpoints = useMemo(() => {
    if (!selectedDriver) return null;

    const start = selectedDriver.coordinates;
    let end: [number, number] | null = null;
    const waypoints: { coordinates: [number, number]; label: string }[] = [];

    if (selectedDriver.status === 'IN_TRIP' && selectedDriver.active_order_id) {
      const order = orders.find(
        (o) => o.order_id === selectedDriver.active_order_id
      );
      if (order) {
        end = !selectedDriver.passenger_picked_up
          ? order.origin_coords
          : order.dest_coords;
      }
    } else if (selectedDriver.active_rec_hex_id) {
      const route = selectedDriver.route || [];
      const endHexId =
        route.length > 0
          ? route[route.length - 1]!
          : selectedDriver.active_rec_hex_id;
      const [eLat, eLng] = h3.cellToLatLng(endHexId);
      end = [eLng, eLat];

      if (route.length > 1) {
        for (let i = 0; i < route.length - 1; i++) {
          const [lat, lng] = h3.cellToLatLng(route[i]!);
          waypoints.push({
            coordinates: [lng, lat],
            label: `${i + 1}`,
          });
        }
      }
    }

    if (!end) return null;

    // Calculate bearing
    const [startLng, startLat] = start;
    const [endLng, endLat] = end;

    const startLatRad = (startLat * Math.PI) / 180;
    const endLatRad = (endLat * Math.PI) / 180;
    const dLngRad = ((endLng - startLng) * Math.PI) / 180;

    const y = Math.sin(dLngRad) * Math.cos(endLatRad);
    const x =
      Math.cos(startLatRad) * Math.sin(endLatRad) -
      Math.sin(startLatRad) * Math.cos(endLatRad) * Math.cos(dLngRad);

    const b = (Math.atan2(y, x) * 180) / Math.PI;
    const bearing = (b + 360) % 360;

    return { start, end, bearing, waypoints };
  }, [selectedDriver, orders]);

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
      setSelectedDriverId((prev) =>
        prev === props.driver_id ? null : props.driver_id
      );
      setHexPopup(null);
    },
    []
  );

  // Setup click listeners
  useEffect(() => {
    if (!map) return;
    const nativeMap = map.getMap();

    nativeMap.on('click', 'sim-hex-hit', handleHexClick);
    nativeMap.on('click', 'sim-driver-circles', handleDriverClick);

    const setCursorPointer = () => {
      nativeMap.getCanvas().style.cursor = 'pointer';
    };
    const resetCursor = () => {
      nativeMap.getCanvas().style.cursor = '';
    };

    nativeMap.on('mouseenter', 'sim-hex-hit', setCursorPointer);
    nativeMap.on('mouseleave', 'sim-hex-hit', resetCursor);
    nativeMap.on('mouseenter', 'sim-driver-circles', setCursorPointer);
    nativeMap.on('mouseleave', 'sim-driver-circles', resetCursor);

    return () => {
      nativeMap.off('click', 'sim-hex-hit', handleHexClick);
      nativeMap.off('click', 'sim-driver-circles', handleDriverClick);
      nativeMap.off('mouseenter', 'sim-hex-hit', setCursorPointer);
      nativeMap.off('mouseleave', 'sim-hex-hit', resetCursor);
      nativeMap.off('mouseenter', 'sim-driver-circles', setCursorPointer);
      nativeMap.off('mouseleave', 'sim-driver-circles', resetCursor);
    };
  }, [map, handleHexClick, handleDriverClick]);

  // Visual Map Encoding paint configurations
  const driverCircleColors = useMemo(() => {
    if (isABTestMode) {
      return [
        'case',
        // Cohort is TREATMENT
        ['==', ['get', 'cohort'], 'TREATMENT'],
        [
          'case',
          ['==', ['get', 'status'], 'ONLINE'],
          '#8b5cf6', // Violet
          ['==', ['get', 'status'], 'IN_TRIP'],
          '#4f46e5', // Indigo
          '#64748b',
        ],
        // Cohort is CONTROL (or other)
        [
          'case',
          ['==', ['get', 'status'], 'ONLINE'],
          '#22c55e', // Green
          ['==', ['get', 'status'], 'IN_TRIP'],
          '#3b82f6', // Blue
          '#64748b',
        ],
      ] as maplibregl.ExpressionSpecification;
    } else {
      return [
        'match',
        ['get', 'status'],
        'ONLINE',
        '#10b981', // Green
        'IN_TRIP',
        '#3b82f6', // Blue
        '#64748b', // Slate
      ] as maplibregl.ExpressionSpecification;
    }
  }, [isABTestMode]);

  return (
    <>
      {/* Hexagon Grid Source & Layers */}
      <Source id="sim-hexes" type="geojson" data={hexGeoJson}>
        <Layer
          id="sim-hex-fill"
          type="fill"
          paint={{
            'fill-color': [
              'interpolate',
              ['linear'],
              ['get', 'opportunity_score'],
              0,
              '#10b981', // green
              50,
              '#f59e0b', // amber
              75,
              '#ef4444', // red
              100,
              '#b91c1c', // dark red
            ],
            'fill-opacity': 0.25,
          }}
        />
        <Layer
          id="sim-hex-outline"
          type="line"
          paint={{
            'line-color': '#cbd5e1',
            'line-width': 1,
            'line-opacity': 0.4,
          }}
        />
        <Layer
          id="sim-hex-hit"
          type="fill"
          paint={{
            'fill-color': '#000000',
            'fill-opacity': 0,
          }}
        />
      </Source>

      {/* Driver Source & Layers */}
      <Source id="sim-drivers" type="geojson" data={driversGeoJson}>
        <Layer
          id="sim-driver-circles"
          type="circle"
          paint={{
            'circle-color': driverCircleColors,
            'circle-radius': [
              'case',
              ['==', ['get', 'driver_id'], selectedDriverId ?? ''],
              10,
              7,
            ],
            'circle-stroke-color': [
              'case',
              ['==', ['get', 'driver_id'], selectedDriverId ?? ''],
              '#ffffff',
              '#0f172a',
            ],
            'circle-stroke-width': [
              'case',
              ['==', ['get', 'driver_id'], selectedDriverId ?? ''],
              3,
              1.5,
            ],
          }}
        />
        {/* l10m_order label above driver circles */}
        <Layer
          id="sim-driver-l10m-label"
          type="symbol"
          layout={{
            'text-field': ['to-string', ['get', 'l10m_order']],
            'text-size': 9,
            'text-offset': [0, -1.4],
            'text-anchor': 'bottom',
            'text-allow-overlap': true,
          }}
          paint={{
            'text-color': '#ffffff',
            'text-halo-color': '#0f172a',
            'text-halo-width': 1,
          }}
        />
      </Source>

      {/* Route lines */}
      {routeGeoJson && (
        <Source id="sim-route" type="geojson" data={routeGeoJson}>
          <Layer
            id="sim-route-glow"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color':
                selectedDriver?.status === 'IN_TRIP' ? '#fb923c' : '#8b5cf6', // orange for trips, purple for cruise
              'line-width': 8,
              'line-opacity': 0.2,
              'line-blur': 4,
            }}
          />
          <Layer
            id="sim-route-line"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color':
                selectedDriver?.status === 'IN_TRIP' ? '#f97316' : '#a78bfa',
              'line-width': 2.5,
              'line-dasharray': [3, 2],
            }}
          />
        </Source>
      )}

      {/* Route Endpoints & Markers */}
      {routeEndpoints && (
        <>
          {/* Driver Heading Indicator */}
          <Marker
            longitude={routeEndpoints.start[0]}
            latitude={routeEndpoints.start[1]}
            anchor="center"
          >
            <div className="relative flex items-center justify-center">
              <span className="absolute inline-flex h-8 w-8 animate-ping rounded-full bg-violet-400 opacity-30"></span>
              <div
                className="flex h-7 w-7 items-center justify-center rounded-full bg-violet-500 text-white shadow-md border-2 border-white"
                style={{ transform: `rotate(${routeEndpoints.bearing}deg)` }}
              >
                <ArrowUp className="w-4 h-4 fill-white stroke-[2.5]" />
              </div>
            </div>
          </Marker>

          {/* Intermediate Route Waypoints */}
          {routeEndpoints.waypoints.map((wp, idx) => (
            <Marker
              key={`sim-wp-${idx}`}
              longitude={wp.coordinates[0]}
              latitude={wp.coordinates[1]}
              anchor="center"
            >
              <div className="relative flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-white font-bold text-[10px] shadow-sm border border-white">
                {wp.label}
              </div>
            </Marker>
          ))}

          {/* Target Destination Marker */}
          <Marker
            longitude={routeEndpoints.end[0]}
            latitude={routeEndpoints.end[1]}
            anchor="center"
          >
            <div className="relative flex items-center justify-center">
              <span className="absolute inline-flex h-8 w-8 animate-ping rounded-full bg-rose-400 opacity-40"></span>
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500 text-white shadow-lg border-2 border-white">
                <MapPin className="w-4 h-4 fill-rose-100 text-rose-600 stroke-[2.5]" />
              </div>
            </div>
          </Marker>
        </>
      )}

      {/* Hex Info Popup */}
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
              {hexPopup.hex_id}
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
