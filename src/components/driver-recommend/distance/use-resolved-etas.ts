import { useEffect, useMemo, useRef } from 'react';
import type { HexRecommendation } from '@/components/driver-recommend/algorithms/index';
import { useDriverStore } from '@/stores/driver-store';
import { ETA_REGISTRY } from './eta-calculator';
import * as h3 from 'h3-js';

export function useResolvedEtas(recommendations: HexRecommendation[]) {
  const etaMethod = useDriverStore((s) => s.etaMethod);
  const etaCache = useDriverStore((s) => s.etaCache);
  const updateEtaCache = useDriverStore((s) => s.updateEtaCache);

  const pendingFetches = useRef<Set<string>>(new Set());

  const activeAlgo = useMemo(
    () => ETA_REGISTRY.find((a) => a.id === etaMethod) ?? ETA_REGISTRY[0]!,
    [etaMethod]
  );

  useEffect(() => {
    // Clear pending fetches if method changes
    pendingFetches.current.clear();
  }, [etaMethod]);

  useEffect(() => {
    if (!activeAlgo.isAsync) return;

    const missingRecs = recommendations.filter((rec) => {
      const cacheKey = `${rec.driver.driver_id}_${rec.targetHex.hex_id}`;
      return (
        etaCache[cacheKey] === undefined &&
        !pendingFetches.current.has(cacheKey)
      );
    });

    if (missingRecs.length === 0) return;

    // Fetch each missing recommendation's ETA
    missingRecs.forEach(async (rec) => {
      const cacheKey = `${rec.driver.driver_id}_${rec.targetHex.hex_id}`;
      pendingFetches.current.add(cacheKey);

      const [lng1, lat1] = rec.driver.coordinates;
      let lat2: number, lng2: number;
      try {
        const coords = h3.cellToLatLng(rec.targetHex.hex_id);
        lat2 = coords[0];
        lng2 = coords[1];
      } catch {
        console.error('Invalid target hex ID:', rec.targetHex.hex_id);
        pendingFetches.current.delete(cacheKey);
        return;
      }

      try {
        const calculated = await activeAlgo.calculate(lat1, lng1, lat2, lng2);
        updateEtaCache({ [cacheKey]: calculated });
      } catch (error) {
        console.error('Error calculating async ETA:', error);
      } finally {
        pendingFetches.current.delete(cacheKey);
      }
    });
  }, [activeAlgo, recommendations, etaCache, updateEtaCache]);
}
