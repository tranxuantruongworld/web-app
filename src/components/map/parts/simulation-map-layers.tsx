import { useState, useCallback, useEffect, useMemo } from 'react';
import { Source, Layer, Popup, Marker, useMap } from 'react-map-gl/maplibre';
import type maplibregl from 'maplibre-gl';
import * as h3 from 'h3-js';
import { useSimulationStore } from '@/stores/simulation-store';
import { ArrowUp, MapPin, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';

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

  const selectedDriverId = useSimulationStore(
    (state) => state.selectedDriverId
  );
  const setSelectedDriverId = useSimulationStore(
    (state) => state.setSelectedDriverId
  );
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
    const features = drivers.map((driver) => {
      const detailedStatus = (() => {
        if (driver.status === 'OFFLINE') return 'OFFLINE';
        if (driver.status === 'IN_TRIP') return 'IN_TRIP';
        if (driver.status === 'ONLINE') {
          if (driver.active_rec_hex_id) return 'REPOSITIONING';
          const isTreatment = !isABTestMode || driver.cohort === 'TREATMENT';
          return isTreatment ? 'RECOMMEND' : 'ONLINE';
        }
        return 'OFFLINE';
      })();

      return {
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
          detailed_status: detailedStatus,
        },
      };
    });
    return { type: 'FeatureCollection' as const, features };
  }, [drivers, isABTestMode]);

  // GeoJSON for selected driver path / destination
  const routeGeoJson = useMemo(() => {
    if (!selectedDriver) return null;

    const coords: [number, number][] = [selectedDriver.coordinates];
    let pathType = 'UNKNOWN';

    if (selectedDriver.status === 'IN_TRIP' && selectedDriver.active_order_id) {
      const order = orders.find(
        (o) => o.order_id === selectedDriver.active_order_id
      );
      if (order) {
        if (!selectedDriver.passenger_picked_up) {
          // Path to passenger pickup point
          coords.push(order.origin_coords);
          pathType = 'PICKING_UP';
        } else {
          // Path carrying passenger to destination
          coords.push(order.dest_coords);
          pathType = 'DELIVERING';
        }
      }
    } else if (selectedDriver.active_rec_hex_id) {
      // Reposition route
      pathType = 'REPOSITIONING';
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
          properties: {
            driver_id: selectedDriver.driver_id,
            path_type: pathType,
          },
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
    let pathType = 'UNKNOWN';

    if (selectedDriver.status === 'IN_TRIP' && selectedDriver.active_order_id) {
      const order = orders.find(
        (o) => o.order_id === selectedDriver.active_order_id
      );
      if (order) {
        if (!selectedDriver.passenger_picked_up) {
          end = order.origin_coords;
          pathType = 'PICKING_UP';
        } else {
          end = order.dest_coords;
          pathType = 'DELIVERING';
        }
      }
    } else if (selectedDriver.active_rec_hex_id) {
      pathType = 'REPOSITIONING';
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

    return { start, end, bearing, waypoints, pathType };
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
      setSelectedDriverId(
        selectedDriverId === props.driver_id ? null : props.driver_id
      );
      setHexPopup(null);
    },
    [selectedDriverId, setSelectedDriverId]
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
    return [
      'match',
      ['get', 'detailed_status'],
      'ONLINE',
      '#10b981', // Green (Trực tuyến)
      'RECOMMEND',
      '#f59e0b', // Amber (Đủ điều kiện gợi ý)
      'REPOSITIONING',
      '#8b5cf6', // Purple (Di chuyển định vị)
      'IN_TRIP',
      '#2563eb', // Blue (Trong chuyến đi)
      'OFFLINE',
      '#64748b', // Slate (Ngoại tuyến)
      '#cbd5e1', // default fallback
    ] as maplibregl.ExpressionSpecification;
  }, []);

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
              11,
              7.5,
            ],
            'circle-stroke-color': [
              'case',
              ['==', ['get', 'driver_id'], selectedDriverId ?? ''],
              '#ffffff',
              ['==', ['get', 'cohort'], 'TREATMENT'],
              '#ec4899', // Treatment outline (Rose Pink)
              '#0f172a', // Control outline (Dark Slate)
            ],
            'circle-stroke-width': [
              'case',
              ['==', ['get', 'driver_id'], selectedDriverId ?? ''],
              3.5,
              2,
            ],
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
              'line-color': [
                'match',
                ['get', 'path_type'],
                'REPOSITIONING',
                '#d8b4fe', // Purple glow
                'PICKING_UP',
                '#ffedd5', // Orange glow
                'DELIVERING',
                '#dbeafe', // Blue glow
                '#cbd5e1', // default fallback
              ],
              'line-width': 10,
              'line-opacity': 0.35,
              'line-blur': 4,
            }}
          />
          <Layer
            id="sim-route-line"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': [
                'match',
                ['get', 'path_type'],
                'REPOSITIONING',
                '#8b5cf6', // Violet main line
                'PICKING_UP',
                '#f97316', // Orange main line
                'DELIVERING',
                '#2563eb', // Blue main line
                '#64748b', // default fallback
              ],
              'line-width': 3.5,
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
            {(() => {
              const markerStyles = (() => {
                if (routeEndpoints.pathType === 'REPOSITIONING') {
                  return {
                    glowColor: 'bg-violet-400',
                    pinBg: 'bg-violet-600',
                    iconColor: 'text-violet-600 fill-violet-100',
                    label: 'Vùng gợi ý nhận đơn (Định vị)',
                    badgeBg: 'bg-violet-600/95 text-white border-violet-400',
                  };
                }
                if (routeEndpoints.pathType === 'PICKING_UP') {
                  return {
                    glowColor: 'bg-orange-400',
                    pinBg: 'bg-orange-600',
                    iconColor: 'text-orange-600 fill-orange-100',
                    label: 'Điểm đón khách (Lấy hàng)',
                    badgeBg: 'bg-orange-600/95 text-white border-orange-400',
                  };
                }
                if (routeEndpoints.pathType === 'DELIVERING') {
                  return {
                    glowColor: 'bg-blue-400',
                    pinBg: 'bg-blue-600',
                    iconColor: 'text-blue-600 fill-blue-100',
                    label: 'Điểm trả khách (Giao hàng)',
                    badgeBg: 'bg-blue-600/95 text-white border-blue-400',
                  };
                }
                return {
                  glowColor: 'bg-rose-400',
                  pinBg: 'bg-rose-600',
                  iconColor: 'text-rose-600 fill-rose-100',
                  label: 'Điểm đến',
                  badgeBg: 'bg-rose-600/95 text-white border-rose-400',
                };
              })();

              return (
                <div className="relative flex flex-col items-center select-none pointer-events-none group">
                  {/* Floating label above pin */}
                  <div
                    className={`absolute bottom-9 px-2 py-1 rounded shadow-lg border text-[10px] font-bold whitespace-nowrap backdrop-blur-sm transition-all duration-300 ${markerStyles.badgeBg}`}
                  >
                    {markerStyles.label}
                  </div>

                  {/* Target Pin */}
                  <div className="relative flex items-center justify-center">
                    <span
                      className={`absolute inline-flex h-8 w-8 animate-ping rounded-full opacity-40 ${markerStyles.glowColor}`}
                    ></span>
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-white shadow-lg border-2 border-white ${markerStyles.pinBg}`}
                    >
                      <MapPin
                        className={`w-4 h-4 stroke-[2.5] ${markerStyles.iconColor}`}
                      />
                    </div>
                  </div>
                </div>
              );
            })()}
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

      {/* Floating HUD for Selected Driver / Thông tin xe đang chọn */}
      {selectedDriver && (
        <div className="absolute bottom-[310px] left-[420px] z-10 bg-card/90 backdrop-blur-md p-4 rounded-xl border border-border shadow-xl text-xs space-y-3 w-64 pointer-events-auto select-none">
          <div className="flex items-center justify-between border-b border-border/50 pb-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-semibold text-foreground truncate">
                {selectedDriver.name}
              </span>
              <span className="text-[10px] text-muted-foreground shrink-0">
                ({selectedDriver.driver_id})
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-5 w-5 p-0 text-muted-foreground hover:text-foreground shrink-0"
              onClick={() => setSelectedDriverId(null)}
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground text-[11px]">
                Hành vi hiện tại:
              </span>
              {(() => {
                if (selectedDriver.status === 'IN_TRIP') {
                  return selectedDriver.passenger_picked_up ? (
                    <Badge className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-900 text-[10px] font-medium px-1.5 py-0">
                      Chở khách
                    </Badge>
                  ) : (
                    <Badge className="bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-900 text-[10px] font-medium px-1.5 py-0">
                      Đón khách
                    </Badge>
                  );
                }
                return selectedDriver.active_rec_hex_id ? (
                  <Badge className="bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-200 dark:border-violet-900 text-[10px] font-medium px-1.5 py-0">
                    Định vị lại
                  </Badge>
                ) : (
                  <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-900 text-[10px] font-medium px-1.5 py-0">
                    Đang rảnh
                  </Badge>
                );
              })()}
            </div>

            <div className="text-[11px] leading-relaxed text-muted-foreground">
              {(() => {
                if (selectedDriver.status === 'IN_TRIP') {
                  if (!selectedDriver.passenger_picked_up) {
                    return (
                      <p>
                        Xe đang di chuyển dọc tuyến đường nét đứt màu{' '}
                        <span className="text-orange-500 font-semibold">
                          Cam
                        </span>{' '}
                        để **đến điểm đón khách (lấy hàng)**. Khi tới nơi nhận,
                        trạng thái sẽ đổi sang chở khách.
                      </p>
                    );
                  } else {
                    return (
                      <p>
                        Xe đang di chuyển dọc tuyến đường nét đứt màu{' '}
                        <span className="text-blue-500 font-semibold">
                          Xanh dương
                        </span>{' '}
                        để **chở khách đến điểm trả khách (giao hàng)**.
                      </p>
                    );
                  }
                }
                if (selectedDriver.active_rec_hex_id) {
                  return (
                    <p>
                      Xe đang di chuyển dọc tuyến đường nét đứt màu{' '}
                      <span className="text-violet-500 font-semibold">Tím</span>{' '}
                      theo **gợi ý điều phối thông minh** (di chuyển tới khu vực
                      tiềm năng có mật độ đơn cao để chờ đón khách).
                    </p>
                  );
                }
                return (
                  <p>
                    Xe đang trực tuyến (Online) ở chế độ **đứng rảnh** tại chỗ
                    để chờ hệ thống tự động phân bổ đơn hàng mới.
                  </p>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Floating Legend / Chú giải trạng thái tài xế */}
      <div className="absolute bottom-6 left-[420px] z-10 bg-card/90 backdrop-blur-md p-4 rounded-xl border border-border shadow-xl text-xs space-y-3 w-64 pointer-events-auto select-none">
        <div className="flex items-center justify-between">
          <h4 className="font-semibold text-foreground">Trạng thái tài xế</h4>
          <Badge
            variant="outline"
            className="text-[9px] px-1.5 py-0 font-normal"
          >
            Mô phỏng
          </Badge>
        </div>
        <div className="space-y-2 text-muted-foreground">
          <div className="flex items-center gap-2.5">
            <span className="w-3 h-3 rounded-full bg-[#10b981] border border-slate-900/50"></span>
            <span className="text-foreground text-[11px] font-medium">
              Trực tuyến (Chờ đơn)
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="w-3 h-3 rounded-full bg-[#f59e0b] border border-slate-900/50"></span>
            <span className="text-foreground text-[11px] font-medium">
              Đủ ĐK gợi ý (Recommend)
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="w-3 h-3 rounded-full bg-[#8b5cf6] border border-slate-900/50"></span>
            <span className="text-foreground text-[11px] font-medium">
              Di chuyển định vị lại
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="w-3 h-3 rounded-full bg-[#2563eb] border border-slate-900/50"></span>
            <span className="text-foreground text-[11px] font-medium">
              Đang thực hiện chuyến đi
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="w-3 h-3 rounded-full bg-[#64748b] border border-slate-900/50"></span>
            <span className="text-foreground text-[11px] font-medium">
              Ngoại tuyến (Offline)
            </span>
          </div>
        </div>
        <Separator className="bg-border/60" />
        <div className="space-y-1.5">
          <h5 className="font-semibold text-foreground text-[9px] uppercase tracking-wider">
            Viền hiển thị phân nhóm
          </h5>
          <div className="grid grid-cols-2 gap-2 mt-1">
            <div className="flex items-center gap-1.5 text-[10px]">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-500/20 border border-[#0f172a] border-2"></span>
              <span className="font-medium">Ctrl (Đối chứng)</span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px]">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-500/20 border border-[#ec4899] border-2"></span>
              <span className="font-medium">Trmt (Nhận gợi ý)</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
