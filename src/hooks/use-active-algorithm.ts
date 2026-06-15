/**
 * useActiveAlgorithm
 * ──────────────────
 * Trả về instance RecommendationAlgorithm đang active với config hiện tại.
 * Là nguồn sự thật duy nhất cho thuật toán — tất cả component nên dùng hook này
 * thay vì đọc ALGORITHM_REGISTRY trực tiếp.
 */

import { useMemo } from 'react';
import { useDriverStore } from '@/stores/driver-store';
import { ALGORITHM_REGISTRY } from '@/components/driver-recommend/algorithms/registry';
import type { RecommendationAlgorithm } from '@/components/driver-recommend/algorithms/index';

export function useActiveAlgorithm(): RecommendationAlgorithm {
  const activeAlgorithmId = useDriverStore((s) => s.activeAlgorithmId);
  const algorithmConfigs = useDriverStore((s) => s.algorithmConfigs);

  return useMemo(() => {
    const base =
      ALGORITHM_REGISTRY.find((a) => a.id === activeAlgorithmId) ??
      ALGORITHM_REGISTRY[0]!;

    const storedConfig = algorithmConfigs[base.id];
    if (!storedConfig) return base;

    // Merge stored config với default values của từng field
    const merged: Record<string, number | string> = {};
    for (const field of base.configSchema) {
      merged[field.id] =
        storedConfig[field.id] !== undefined
          ? storedConfig[field.id]!
          : field.defaultValue;
    }
    return base.withConfig(merged);
  }, [activeAlgorithmId, algorithmConfigs]);
}
