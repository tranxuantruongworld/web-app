import type { EtaAlgorithm } from '../types';
import { getValhallaUrl, VALHALLA_CLIENT_HEADERS } from '@/utils/valhalla';
import { calculateHaversineEta } from './haversine';

export async function fetchValhallaEta(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): Promise<number> {
  const url = `${getValhallaUrl()}/route`;
  const body = {
    locations: [
      { lat: lat1, lon: lon1, type: 'break' },
      { lat: lat2, lon: lon2, type: 'break' },
    ],
    costing: 'auto',
    units: 'kilometers',
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...VALHALLA_CLIENT_HEADERS,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error('Valhalla request failed');
    const data = await res.json();
    const timeSec = data.trip?.summary?.time ?? 0;
    return parseFloat((timeSec / 60).toFixed(1));
  } catch (error) {
    console.error('Error fetching Valhalla ETA:', error);
    // Fallback to Haversine if request fails
    return calculateHaversineEta(lat1, lon1, lat2, lon2);
  }
}

export const valhallaAlgorithm: EtaAlgorithm = {
  id: 'valhalla',
  name: 'Valhalla (Đường thực tế)',
  description:
    'Sử dụng dịch vụ định tuyến Valhalla để tính khoảng cách thực tế.',
  isAsync: true,
  calculate: (lat1, lon1, lat2, lon2) =>
    fetchValhallaEta(lat1, lon1, lat2, lon2),
};
