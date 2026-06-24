export interface EtaAlgorithm {
  id: string;
  name: string;
  description?: string;
  isAsync?: boolean;
  calculate: (
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ) => number | Promise<number>;
}
