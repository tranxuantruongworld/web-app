import type { DriverData, HexData } from '@/data/static-dataset';

// ─── Config schema ─────────────────────────────────────────────────────────────

/** Một trường config kiểu slider số */
export interface SliderConfigField {
  type: 'slider';
  id: string;
  label: string;
  description?: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

/** Một trường config kiểu dropdown select */
export interface SelectConfigField {
  type: 'select';
  id: string;
  label: string;
  description?: string;
  options: { value: string; label: string }[];
  defaultValue: string;
}

export type ConfigFieldSchema = SliderConfigField | SelectConfigField;

/** Config value map: id → giá trị hiện tại */
export type AlgorithmConfig = Record<string, number | string>;

// ─── Recommendation types ──────────────────────────────────────────────────────

export interface HexRecommendation {
  driver: DriverData;
  targetHex: HexData;
  score: number;
  eta_min: number;
}

// ─── Algorithm interface ───────────────────────────────────────────────────────

/**
 * Interface mà mọi thuật toán recommend phải implement.
 *
 * Để thêm thuật toán mới:
 *   1. Tạo file trong `algorithms/`, implement interface này
 *   2. Đăng ký vào `registry.ts`
 *
 * Config pattern:
 *   - `configSchema` mô tả các tham số có thể chỉnh
 *   - `config` chứa giá trị hiện tại
 *   - `withConfig(newConfig)` trả về instance mới với config đã cập nhật
 */
export interface RecommendationAlgorithm {
  /** Định danh duy nhất */
  id: string;
  /** Tên hiển thị */
  name: string;
  /** Mô tả ngắn về thuật toán (hiện trên settings) */
  description?: string;
  /** Schema mô tả các tham số có thể cấu hình */
  configSchema: ConfigFieldSchema[];
  /** Giá trị config hiện tại */
  config: AlgorithmConfig;
  /** Tạo instance mới với config đã cập nhật */
  withConfig: (config: AlgorithmConfig) => RecommendationAlgorithm;

  /** Lọc tài xế đủ điều kiện nhận recommend */
  getEligibleDrivers: (drivers: DriverData[]) => DriverData[];
  /**
   * Lọc các hex đủ điều kiện làm đích cho một driver cụ thể.
   * Mỗi thuật toán định nghĩa tiêu chí riêng: ring H3, score tối thiểu, thời tiết, v.v.
   */
  getEligibleHexes: (driver: DriverData, hexes: HexData[]) => HexData[];
  /** Tính toàn bộ danh sách recommend */
  buildRecommendations: (
    drivers: DriverData[],
    hexes: HexData[]
  ) => HexRecommendation[];
  /** Sinh text giải thích cho một recommend */
  buildReasonText: (rec: HexRecommendation) => string;
}
