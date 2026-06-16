/**
 * Algorithm Registry
 * ──────────────────
 * Đăng ký các thuật toán recommend khả dụng ở đây.
 * Thứ tự trong mảng xác định thứ tự hiển thị trên UI (nếu có nhiều thuật toán).
 *
 * Để thêm thuật toán mới:
 *   1. Tạo file mới trong thư mục `algorithms/`, ví dụ `cmsr.ts`
 *   2. Implement interface `RecommendationAlgorithm` từ `./index`
 *   3. Import và thêm vào mảng `ALGORITHM_REGISTRY` bên dưới
 */

import type { RecommendationAlgorithm } from './index';
import { greedyScoreAlgorithm } from './greedy-score';
import { demandGapAlgorithm } from './demand-gap';
import { mcmfAlgorithm } from './mcmf-optimization';
import { cmsrAlgorithm } from './cmsr';

export const ALGORITHM_REGISTRY: RecommendationAlgorithm[] = [
  greedyScoreAlgorithm,
  demandGapAlgorithm,
  mcmfAlgorithm,
  cmsrAlgorithm,
];

export const DEFAULT_ALGORITHM_ID = greedyScoreAlgorithm.id;
