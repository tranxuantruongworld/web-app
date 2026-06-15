import * as h3 from 'h3-js';

export interface HexData {
  hex_id: string;
  opportunity_score: number; // 0 - 100
  demand_car: number;
  supply_car: number;
  capacity_car: number;
  weather: 'sunny' | 'light_rain' | 'heavy_rain';
}

export type DriverStatus = 'ONLINE' | 'OFFLINE' | 'IN_TRIP';

export interface DriverData {
  driver_id: string;
  name: string;
  vehicle_type: 'car' | 'bike';
  coordinates: [number, number]; // [lng, lat]
  current_hex: string;
  idle_duration: number; // in minutes
  familiar_hexes: string[];
  status: DriverStatus;
  l10m_order: number; // orders completed in last 10 minutes
}

export interface StaticDataset {
  hexes: HexData[];
  drivers: DriverData[];
}

// Hanoi city center: Hoan Kiem Lake area
const HANOI_CENTER_LAT = 21.0285;
const HANOI_CENTER_LNG = 105.8542;
const H3_RESOLUTION = 7;

const WEATHER_OPTIONS: HexData['weather'][] = [
  'sunny',
  'light_rain',
  'heavy_rain',
];

const DRIVER_NAMES = [
  'Nguyễn Văn An',
  'Trần Thị Bình',
  'Lê Văn Cường',
  'Phạm Thị Dung',
  'Hoàng Văn Đức',
  'Vũ Thị Em',
  'Đặng Văn Phong',
  'Bùi Thị Giang',
  'Đỗ Văn Hải',
  'Ngô Thị Hoa',
  'Phan Văn Ích',
  'Lý Thị Kim',
  'Đinh Văn Long',
  'Trương Thị Mai',
  'Dương Văn Nam',
  'Lưu Thị Oanh',
  'Chu Văn Phú',
  'Hà Thị Quỳnh',
  'Tô Văn Rồng',
  'Thái Thị Sen',
  'Nông Văn Tài',
  'Lương Thị Uyên',
  'Điền Văn Vinh',
  'Thân Thị Xuân',
  'Kiều Văn Yến',
  'Mạc Thị Zung',
  'Vương Văn Anh',
  'Đoàn Thị Bảo',
  'Cù Văn Chiến',
  'Tạ Thị Dịu',
];

function seededRand(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

export function generateMockDataset(): StaticDataset {
  const rand = seededRand(42);

  // Generate 50 H3 hexagons using gridDisk around Hanoi center
  const centerHex = h3.latLngToCell(
    HANOI_CENTER_LAT,
    HANOI_CENTER_LNG,
    H3_RESOLUTION
  );

  // gridDisk(k=4) gives 61 cells; we slice to 50.
  const hexRing = Array.from(new Set([...h3.gridDisk(centerHex, 4)])).slice(
    0,
    50
  );

  const hexes: HexData[] = hexRing.map((hex_id) => {
    const demand_car = Math.floor(rand() * 50) + 5;
    const supply_car = Math.floor(rand() * 30) + 2;
    const capacity_car = supply_car + Math.floor(rand() * 20) + 5;
    const opportunity_score = Math.min(
      100,
      Math.floor(((demand_car - supply_car) / capacity_car) * 100 + rand() * 30)
    );

    return {
      hex_id,
      opportunity_score: Math.max(0, opportunity_score),
      demand_car,
      supply_car,
      capacity_car,
      weather:
        WEATHER_OPTIONS[Math.floor(rand() * WEATHER_OPTIONS.length)] ?? 'sunny',
    };
  });

  // Generate 30 drivers placed at centers of hex cells
  const drivers: DriverData[] = Array.from({ length: 30 }, (_, i) => {
    const hexIndex = Math.floor(rand() * hexes.length);
    const hex = hexes[hexIndex]!;
    const [centerLat, centerLng] = h3.cellToLatLng(hex.hex_id);
    const boundary = h3.cellToBoundary(hex.hex_id);
    const vertexIndex = Math.floor(rand() * boundary.length);
    const vertex = boundary[vertexIndex]!;
    const factor = rand() * 0.75 + 0.1;
    const lat = centerLat + (vertex[0] - centerLat) * factor;
    const lng = centerLng + (vertex[1] - centerLng) * factor;

    const vehicle_type: DriverData['vehicle_type'] =
      rand() > 0.4 ? 'car' : 'bike';

    // Pick 3-6 familiar hexes from the list
    const familiarCount = Math.floor(rand() * 4) + 3;
    const familiar_hexes: string[] = [];
    for (let j = 0; j < familiarCount; j++) {
      const fIdx = Math.floor(rand() * hexes.length);
      const fHex = hexes[fIdx]?.hex_id;
      if (fHex && !familiar_hexes.includes(fHex)) {
        familiar_hexes.push(fHex);
      }
    }

    // Assign status: 50% ONLINE, 25% OFFLINE, 25% IN_TRIP
    const statusRoll = rand();
    const status: DriverData['status'] =
      statusRoll < 0.5 ? 'ONLINE' : statusRoll < 0.75 ? 'OFFLINE' : 'IN_TRIP';

    // l10m_order: ONLINE drivers mostly 0-1 orders, others 1-4
    const l10m_order =
      status === 'ONLINE'
        ? Math.random() < 0.6
          ? 0
          : Math.floor(rand() * 2) + 1
        : Math.floor(rand() * 4) + 1;

    return {
      driver_id: `DRV-${String(i + 1).padStart(3, '0')}`,
      name: DRIVER_NAMES[i] ?? `Driver ${i + 1}`,
      vehicle_type,
      coordinates: [lng, lat],
      current_hex: hex.hex_id,
      idle_duration: Math.floor(rand() * 25) + 1,
      familiar_hexes,
      status,
      l10m_order,
    };
  });

  return { hexes, drivers };
}

export const STATIC_DATASET: StaticDataset = generateMockDataset();
