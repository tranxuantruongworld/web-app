import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StaticAnalyzerPanel } from './static-analyzer-panel';
import { toast } from 'sonner';

const mockSetSelectedDriver = vi.fn();
const mockSetStaticDataset = vi.fn();
const mockResetStaticDataset = vi.fn();

vi.mock('@/stores/driver-store', () => ({
  useDriverStore: vi.fn((selector) =>
    selector({
      selectedDriver: null,
      setSelectedDriver: mockSetSelectedDriver,
      staticDataset: {
        hexes: [{ hex_id: '8769a0d28ffffff', opportunity_score: 80 }],
        drivers: [
          {
            driver_id: 'DRV-001',
            name: 'Nguyễn Văn An',
            vehicle_type: 'car',
            coordinates: [105.8542, 21.0285],
            current_hex: '8769a0d28ffffff',
            idle_duration: 15,
            familiar_hexes: ['8769a0d28ffffff'],
            status: 'ONLINE',
            l10m_order: 0,
          },
        ],
      },
      setStaticDataset: mockSetStaticDataset,
      resetStaticDataset: mockResetStaticDataset,
      activeAlgorithmId: 'mock-algo',
      algorithmConfigs: {
        'mock-algo': {},
      },
      setActiveAlgorithm: vi.fn(),
      updateAlgorithmConfig: vi.fn(),
    })
  ),
}));

vi.mock('@/hooks/use-active-algorithm', () => ({
  useActiveAlgorithm: vi.fn(() => ({
    id: 'mock-algo',
    name: 'Mock Algorithm',
    description: 'Mock Description',
    configSchema: [],
    config: {},
    getEligibleDrivers: vi.fn((drivers) => drivers),
    getEligibleHexes: vi.fn(() => []),
    buildRecommendations: vi.fn(() => []),
    buildReasonText: vi.fn(() => 'Mock reason'),
  })),
}));

vi.mock('@/hooks/use-hex-recommendation', () => ({
  useHexRecommendation: vi.fn(() => ({
    selectedRec: null,
    setSelectedRec: vi.fn(),
    streamedText: '',
    isStreaming: false,
    triggerStream: vi.fn(),
  })),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock URL.createObjectURL and revokeObjectURL for Export test
const mockCreateObjectURL = vi.fn(() => 'mock-url');
const mockRevokeObjectURL = vi.fn();
global.URL.createObjectURL = mockCreateObjectURL;
global.URL.revokeObjectURL = mockRevokeObjectURL;

describe('StaticAnalyzerPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders correctly and displays driver list', () => {
    render(<StaticAnalyzerPanel />);

    // Check tab buttons
    expect(screen.getByText('Fleet')).toBeInTheDocument();
    expect(screen.getByText('Recommend')).toBeInTheDocument();

    // Check drivers count in header
    expect(screen.getByText('Danh sách tài xế')).toBeInTheDocument();

    // Check driver name is rendered in the list
    expect(screen.getByText('Nguyễn Văn An')).toBeInTheDocument();
  });

  it('switches tabs correctly', async () => {
    const user = userEvent.setup();
    render(<StaticAnalyzerPanel />);

    const recommendTab = screen.getByText('Recommend');
    await user.click(recommendTab);

    // Once switched, it should show recommendation panel
    expect(screen.getByText('Recommendations')).toBeInTheDocument();
  });

  it('calls resetStaticDataset when reset button is clicked', async () => {
    const user = userEvent.setup();
    render(<StaticAnalyzerPanel />);

    const resetButton = screen.getByTitle('Reset về mặc định');
    await user.click(resetButton);

    expect(mockResetStaticDataset).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith(
      'Đã khôi phục dữ liệu mặc định.'
    );
  });

  it('triggers download when export button is clicked', async () => {
    const user = userEvent.setup();
    const appendSpy = vi.spyOn(document.body, 'appendChild');
    const removeSpy = vi.spyOn(document.body, 'removeChild');

    render(<StaticAnalyzerPanel />);

    const exportButton = screen.getByTitle('Export dữ liệu JSON');
    await user.click(exportButton);

    expect(mockCreateObjectURL).toHaveBeenCalled();
    expect(appendSpy).toHaveBeenCalled();
    expect(removeSpy).toHaveBeenCalled();
    expect(mockRevokeObjectURL).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Export dữ liệu thành công!');
  });

  it('validates and imports a JSON file correctly', async () => {
    render(<StaticAnalyzerPanel />);

    const fileContent = JSON.stringify({
      hexes: [{ hex_id: '8769a0d28ffffff', opportunity_score: 90 }],
      drivers: [
        {
          driver_id: 'DRV-100',
          name: 'Tài xế Mới',
          vehicle_type: 'car',
          coordinates: [105.8, 21.0],
          current_hex: '8769a0d28ffffff',
          idle_duration: 5,
          familiar_hexes: ['8769a0d28ffffff'],
          status: 'ONLINE',
          l10m_order: 0,
        },
      ],
    });
    const file = new File([fileContent], 'test-fleet.json', {
      type: 'application/json',
    });
    const input = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    expect(input).toBeInTheDocument();

    await fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(mockSetStaticDataset).toHaveBeenCalledWith({
        hexes: [{ hex_id: '8769a0d28ffffff', opportunity_score: 90 }],
        drivers: [
          {
            driver_id: 'DRV-100',
            name: 'Tài xế Mới',
            vehicle_type: 'car',
            coordinates: [105.8, 21.0],
            current_hex: '8769a0d28ffffff',
            idle_duration: 5,
            familiar_hexes: ['8769a0d28ffffff'],
            status: 'ONLINE',
            l10m_order: 0,
          },
        ],
      });
    });
  });

  it('shows error toast when importing invalid JSON schema', async () => {
    render(<StaticAnalyzerPanel />);

    const invalidContent = JSON.stringify({
      hexes: [],
      drivers: [
        {
          // Missing driver_id and name
          vehicle_type: 'car',
        },
      ],
    });

    const file = new File([invalidContent], 'test-invalid.json', {
      type: 'application/json',
    });
    const input = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;

    await fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringContaining(
          'Mỗi tài xế trong "drivers" phải có "driver_id"'
        )
      );
      expect(mockSetStaticDataset).not.toHaveBeenCalled();
    });
  });
});
