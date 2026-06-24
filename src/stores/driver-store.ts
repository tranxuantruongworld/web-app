import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { generateMockDataset } from '@/data/static-dataset';
import type { DriverData, StaticDataset } from '@/data/static-dataset';
import type { AlgorithmConfig } from '@/components/driver-recommend/algorithms/index';
import { DEFAULT_ALGORITHM_ID } from '@/components/driver-recommend/algorithms/registry';

interface DriverState {
  isStaticMode: boolean;
  selectedDriver: DriverData | null;
  /** ID thuật toán đang active */
  activeAlgorithmId: string;
  /**
   * Config riêng của từng thuật toán, keyed by algorithm id.
   * Chỉ lưu config đã được user thay đổi — phần còn lại fallback về defaultValue.
   */
  algorithmConfigs: Record<string, AlgorithmConfig>;
  staticDataset: StaticDataset;
  etaMethod: string;
  etaCache: Record<string, number>;
}

interface DriverActions {
  toggleStaticMode: () => void;
  setStaticMode: (enabled: boolean) => void;
  setSelectedDriver: (driver: DriverData | null) => void;
  setActiveAlgorithm: (id: string) => void;
  updateAlgorithmConfig: (algorithmId: string, config: AlgorithmConfig) => void;
  setStaticDataset: (dataset: StaticDataset) => void;
  resetStaticDataset: () => void;
  setEtaMethod: (method: string) => void;
  updateEtaCache: (cache: Record<string, number>) => void;
  clearEtaCache: () => void;
}

type DriverStore = DriverState & DriverActions;

export const useDriverStore = create<DriverStore>()(
  devtools(
    persist(
      immer((set) => ({
        isStaticMode: false,
        selectedDriver: null,
        activeAlgorithmId: DEFAULT_ALGORITHM_ID,
        algorithmConfigs: {},
        staticDataset: generateMockDataset(),
        etaMethod: 'haversine',
        etaCache: {},

        toggleStaticMode: () =>
          set(
            (state) => {
              state.isStaticMode = !state.isStaticMode;
              state.selectedDriver = null;
            },
            undefined,
            'toggleStaticMode'
          ),

        setStaticMode: (enabled) =>
          set(
            (state) => {
              state.isStaticMode = enabled;
              state.selectedDriver = null;
            },
            undefined,
            'setStaticMode'
          ),

        setSelectedDriver: (driver) =>
          set(
            (state) => {
              state.selectedDriver = driver;
            },
            undefined,
            'setSelectedDriver'
          ),

        setActiveAlgorithm: (id) =>
          set(
            (state) => {
              state.activeAlgorithmId = id;
              state.selectedDriver = null; // reset selection khi đổi thuật toán
            },
            undefined,
            'setActiveAlgorithm'
          ),

        updateAlgorithmConfig: (algorithmId, config) =>
          set(
            (state) => {
              state.algorithmConfigs[algorithmId] = config;
            },
            undefined,
            'updateAlgorithmConfig'
          ),

        setStaticDataset: (dataset) =>
          set(
            (state) => {
              state.staticDataset = dataset;
              state.selectedDriver = null;
            },
            undefined,
            'setStaticDataset'
          ),

        resetStaticDataset: () =>
          set(
            (state) => {
              state.staticDataset = generateMockDataset();
              state.selectedDriver = null;
            },
            undefined,
            'resetStaticDataset'
          ),

        setEtaMethod: (method) =>
          set(
            (state) => {
              state.etaMethod = method;
              state.etaCache = {}; // reset cache khi đổi phương thức
            },
            undefined,
            'setEtaMethod'
          ),

        updateEtaCache: (cache) =>
          set(
            (state) => {
              state.etaCache = { ...state.etaCache, ...cache };
            },
            undefined,
            'updateEtaCache'
          ),

        clearEtaCache: () =>
          set(
            (state) => {
              state.etaCache = {};
            },
            undefined,
            'clearEtaCache'
          ),
      })),
      {
        name: 'driver-store',
        // Chỉ persist algorithm settings, không persist selectedDriver/mode
        partialize: (state) => ({
          activeAlgorithmId: state.activeAlgorithmId,
          algorithmConfigs: state.algorithmConfigs,
          etaMethod: state.etaMethod,
        }),
      }
    ),
    { name: 'driver' }
  )
);
