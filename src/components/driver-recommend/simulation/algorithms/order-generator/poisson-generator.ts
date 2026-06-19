import * as h3 from 'h3-js';
import type { HexData } from '@/data/static-dataset';
import type { SimOrder } from '@/stores/simulation-store';
import type {
  OrderGeneratorAlgorithm,
  OrderGeneratorContext,
  OrderGeneratorResult,
} from './index';
import { haversineDistance, seededRandom } from '../../utils';

export const poissonGenerator: OrderGeneratorAlgorithm = {
  id: 'poisson-opportunity',
  name: 'Poisson (Opportunity Score)',
  description:
    'Sinh đơn hàng ngẫu nhiên dựa theo điểm cơ hội Opportunity Score lịch sử của từng hexagon.',
  generateOrders: (context: OrderGeneratorContext): OrderGeneratorResult => {
    const { hexes, config, currentTick } = context;
    let totalOrdersGenerated = context.totalOrdersGenerated;
    const seedState = { randomSeed: context.randomSeed };
    const orders: SimOrder[] = [];

    hexes.forEach((hex: HexData) => {
      // Xác suất sinh đơn dựa trên opportunity_score và orderRate cấu hình
      const prob =
        (hex.opportunity_score / 100) * (config.orderRate / 10) * 0.15;

      if (seededRandom(seedState) < prob) {
        totalOrdersGenerated += 1;
        const orderId = `ORD-${String(totalOrdersGenerated).padStart(4, '0')}`;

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
