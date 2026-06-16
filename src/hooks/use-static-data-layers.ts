import { useMemo } from 'react';
import * as h3 from 'h3-js';
import type { StaticDataset, DriverData } from '@/data/static-dataset';
import type {
  FeatureCollection,
  Feature,
  Polygon,
  Point,
  LineString,
} from 'geojson';
import type { HexRecommendation } from '@/hooks/use-hex-recommendation';

interface HexProperties {
  hex_id: string;
  opportunity_score: number;
  demand_car: number;
  supply_car: number;
  capacity_car: number;
  weather: string;
}

interface DriverProperties {
  driver_id: string;
  name: string;
  vehicle_type: string;
  current_hex: string;
  idle_duration: number;
  familiar_hexes: string;
  status: string;
  l10m_order: number;
}

interface StaticDataLayers {
  hexGeoJson: FeatureCollection<Polygon, HexProperties>;
  driversGeoJson: FeatureCollection<Point, DriverProperties>;
  /** Line from driver's current position → recommended target hex centroid */
  routeGeoJson: FeatureCollection<LineString> | null;
}

export function useStaticDataLayers(
  dataset: StaticDataset,
  selectedDriver: DriverData | null,
  /** Pass the active recommendation for the selected driver, if any */
  selectedRecommendation?: HexRecommendation | null
): StaticDataLayers {
  const hexGeoJson = useMemo<FeatureCollection<Polygon, HexProperties>>(() => {
    const features: Feature<Polygon, HexProperties>[] = dataset.hexes.map(
      (hex) => {
        // h3.cellToBoundary returns [lat, lng] pairs — swap to [lng, lat] for GeoJSON
        const boundary = h3.cellToBoundary(hex.hex_id);
        const coordinates: [number, number][] = boundary.map(
          ([lat, lng]) => [lng, lat] as [number, number]
        );
        // Close the polygon by repeating the first point
        coordinates.push(coordinates[0]!);

        return {
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [coordinates] },
          properties: {
            hex_id: hex.hex_id,
            opportunity_score: hex.opportunity_score,
            demand_car: hex.demand_car,
            supply_car: hex.supply_car,
            capacity_car: hex.capacity_car,
            weather: hex.weather,
          },
        };
      }
    );

    return { type: 'FeatureCollection', features };
  }, [dataset.hexes]);

  const driversGeoJson = useMemo<
    FeatureCollection<Point, DriverProperties>
  >(() => {
    const features: Feature<Point, DriverProperties>[] = dataset.drivers.map(
      (driver) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: driver.coordinates },
        properties: {
          driver_id: driver.driver_id,
          name: driver.name,
          vehicle_type: driver.vehicle_type,
          current_hex: driver.current_hex,
          idle_duration: driver.idle_duration,
          familiar_hexes: JSON.stringify(driver.familiar_hexes),
          status: driver.status,
          l10m_order: driver.l10m_order,
        },
      })
    );

    return { type: 'FeatureCollection', features };
  }, [dataset.drivers]);

  /**
   * Route: a single line from the driver's current position
   * to the centroid of the recommended target hex.
   */
  const routeGeoJson = useMemo<FeatureCollection<LineString> | null>(() => {
    if (!selectedDriver || !selectedRecommendation) return null;

    const coords: [number, number][] = [
      selectedDriver.coordinates as [number, number],
    ];

    const recWithRoute = selectedRecommendation as { route?: string[] };
    if (recWithRoute.route && recWithRoute.route.length > 0) {
      for (const hexId of recWithRoute.route) {
        const [lat, lng] = h3.cellToLatLng(hexId);
        coords.push([lng, lat]);
      }
    } else {
      const [targetLat, targetLng] = h3.cellToLatLng(
        selectedRecommendation.targetHex.hex_id
      );
      coords.push([targetLng, targetLat]);
    }

    const feature: Feature<LineString> = {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: coords,
      },
      properties: {
        driver_id: selectedDriver.driver_id,
      },
    };

    return { type: 'FeatureCollection', features: [feature] };
  }, [selectedDriver, selectedRecommendation]);

  return { hexGeoJson, driversGeoJson, routeGeoJson };
}
