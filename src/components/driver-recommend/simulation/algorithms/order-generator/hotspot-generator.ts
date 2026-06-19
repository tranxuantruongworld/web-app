import * as h3 from 'h3-js';
import type { HexData } from '@/data/static-dataset';
import type { SimOrder } from '@/stores/simulation-store';
import type {
  OrderGeneratorAlgorithm,
  OrderGeneratorContext,
  OrderGeneratorResult,
} from './index';
import { haversineDistance, seededRandom } from '../../utils';

export const hotspotGenerator: OrderGeneratorAlgorithm = {
  id: 'hotspot-focused',
  name: 'Tập trung Điểm nóng (Hotspot-focused)',
  description:
    'Mô phỏng cao điểm tập trung: Nhu cầu dồn mạnh vào các vùng có Opportunity Score >= 60 và cực ít ở các vùng khác.',
  generateOrders: (context: OrderGeneratorContext): OrderGeneratorResult => {
    const { hexes, config, currentTick } = context;
    let totalOrdersGenerated = context.totalOrdersGenerated;
    const seedState = { randomSeed: context.randomSeed };
    const orders: SimOrder[] = [];

    hexes.forEach((hex: HexData) => {
      const isHotspot = hex.opportunity_score >= 60;

      // Nếu là hotspot, xác suất sinh đơn rất cao (gấp ~3.5 lần thông thường)
      // Nếu không phải hotspot, xác suất sinh đơn rất thấp
      const multiplier = isHotspot ? 0.5 : 0.02;
      const prob =
        (hex.opportunity_score / 100) * (config.orderRate / 10) * multiplier;

      if (seededRandom(seedState) < prob) {
        totalOrdersGenerated += 1;
        const orderId = `ORD-${String(totalOrdersGenerated).padStart(4, '0')}`;

        // Điểm đến có thể là bất kỳ đâu ngoài hex xuất phát
        const eligibleDestinations = hexes.filter(
          (h: HexData) => h.hex_id !== hex.hex_id
        );
        const destHex =
          eligibleDestinations[
            Math.floor(seededRandom(seedState) * eligibleDestinations.length)
          ] || hex;

        const [oLat, oLng] = h3.cellToLatLng(hex.hex_id);
        const [dLat, dLng] = h3.cellToLatLng(destHex.hex_id);

        const distance = haversineDistance([oLng, oLat], [dLng, dLat]);
        const fare = Math.round(config.baseFare + distance * config.farePerKm);

        orders.push({
          order_id: orderId,
          origin_hex: hex.hex_id,
          origin_coords: [oLng, oLat],
          dest_hex: destHex.hex_id,
          dest_coords: [dLng, dLat],
          status: 'PENDING',
          fare,
          created_tick: currentTick,
        });
      }
    });

    return {
      orders,
      updatedRandomSeed: seedState.randomSeed,
    };
  },
};
