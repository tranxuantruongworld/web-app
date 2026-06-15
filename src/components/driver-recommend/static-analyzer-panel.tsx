import { useState, useRef } from 'react';
import { useDriverStore } from '@/stores/driver-store';
import type { DriverData } from '@/data/static-dataset';
import {
  Bot,
  Users,
  Settings,
  Upload,
  Download,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { HexRecommendationPanel } from './hex-recommendation-panel';
import { DriverListItem } from './components/driver-list';
import { useActiveAlgorithm } from '@/hooks/use-active-algorithm';
import { AlgorithmSettingsSheet } from './algorithm-settings-sheet';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

/* ── Tab button ──────────────────────────────────────────────────────────────── */
function TabBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors',
        active
          ? 'bg-background shadow-sm text-foreground'
          : 'text-muted-foreground hover:text-foreground hover:bg-background/60'
      )}
    >
      {children}
    </button>
  );
}

type TabId = 'fleet' | 'recommend';

/* ── Fleet tab ───────────────────────────────────────────────────────────────── */
function FleetTab({
  drivers,
  selectedDriver,
  onSelectDriver,
}: {
  drivers: DriverData[];
  selectedDriver: DriverData | null;
  onSelectDriver: (driver: DriverData | null) => void;
}) {
  return (
    <div className="flex flex-col flex-1 overflow-y-auto">
      <div
        className="flex flex-col flex-shrink-0"
        style={{ maxHeight: '100%' }}
      >
        <div className="flex items-center gap-2 px-3 py-2 border-b">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Danh sách tài xế
          </span>
          <Badge variant="secondary" className="ml-auto text-xs">
            {drivers.length}
          </Badge>
        </div>
        <div className="overflow-y-auto px-2 py-2 space-y-1">
          {drivers.map((driver) => (
            <DriverListItem
              key={driver.driver_id}
              driver={driver}
              isSelected={selectedDriver?.driver_id === driver.driver_id}
              onClick={() =>
                onSelectDriver(
                  selectedDriver?.driver_id === driver.driver_id ? null : driver
                )
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Main panel ──────────────────────────────────────────────────────────────── */
export function StaticAnalyzerPanel() {
  const [activeTab, setActiveTab] = useState<TabId>('fleet');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const selectedDriver = useDriverStore((state) => state.selectedDriver);
  const setSelectedDriver = useDriverStore((state) => state.setSelectedDriver);
  const staticDataset = useDriverStore((state) => state.staticDataset);
  const setStaticDataset = useDriverStore((state) => state.setStaticDataset);
  const resetStaticDataset = useDriverStore(
    (state) => state.resetStaticDataset
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  const { drivers } = staticDataset;

  const algorithm = useActiveAlgorithm();

  const eligibleCount = algorithm.getEligibleDrivers(drivers).length;

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleImportFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const parsed = JSON.parse(text);

        if (!parsed || typeof parsed !== 'object') {
          throw new Error('Dữ liệu không đúng định dạng JSON object');
        }
        if (!Array.isArray(parsed.hexes) || !Array.isArray(parsed.drivers)) {
          throw new Error('JSON phải chứa danh sách "hexes" và "drivers"');
        }

        // Validate hexes
        for (const hex of parsed.hexes) {
          if (!hex.hex_id || typeof hex.opportunity_score !== 'number') {
            throw new Error(
              'Mỗi hex trong "hexes" phải có "hex_id" và "opportunity_score" (number)'
            );
          }
        }

        // Validate drivers
        for (const driver of parsed.drivers) {
          if (
            !driver.driver_id ||
            !driver.name ||
            !Array.isArray(driver.coordinates) ||
            driver.coordinates.length !== 2
          ) {
            throw new Error(
              'Mỗi tài xế trong "drivers" phải có "driver_id", "name", và "coordinates" [lng, lat]'
            );
          }
        }

        setStaticDataset(parsed);
        toast.success(
          `Import thành công! Đã tải ${parsed.drivers.length} tài xế và ${parsed.hexes.length} hexagons.`
        );
      } catch (err) {
        toast.error(
          `Lỗi import: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    };
    reader.readAsText(file);
  };

  const handleExport = () => {
    try {
      const blob = new Blob([JSON.stringify(staticDataset, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fleet-data-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Export dữ liệu thành công!');
    } catch (err) {
      toast.error(
        `Lỗi export: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleReset = () => {
    resetStaticDataset();
    toast.success('Đã khôi phục dữ liệu mặc định.');
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Hidden file input for import */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleImportFile}
        accept=".json"
        className="hidden"
      />

      {/* ── Tab bar ── */}
      <div className="flex items-center justify-between px-2 py-1.5 bg-muted/60 border-b">
        <div className="flex items-center gap-1">
          <TabBtn
            active={activeTab === 'fleet'}
            onClick={() => setActiveTab('fleet')}
          >
            <Users className="w-3.5 h-3.5" />
            Fleet
          </TabBtn>
          <TabBtn
            active={activeTab === 'recommend'}
            onClick={() => setActiveTab('recommend')}
          >
            <Bot className="w-3.5 h-3.5" />
            Recommend
            {eligibleCount > 0 && (
              <Badge
                variant="secondary"
                className="ml-0.5 px-1.5 py-0 text-[10px] h-4"
              >
                {eligibleCount}
              </Badge>
            )}
          </TabBtn>
        </div>

        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-foreground"
            onClick={handleImportClick}
            title="Import dữ liệu JSON"
          >
            <Upload className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-foreground"
            onClick={handleExport}
            title="Export dữ liệu JSON"
          >
            <Download className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-foreground"
            onClick={handleReset}
            title="Reset về mặc định"
          >
            <RefreshCw className="w-4 h-4" />
          </Button>
          <Separator orientation="vertical" className="h-4 mx-1" />
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-foreground"
            onClick={() => setSettingsOpen((prev) => !prev)}
            title="Cài đặt thuật toán"
          >
            <Settings className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* ── Fleet tab ── */}
      {activeTab === 'fleet' && (
        <FleetTab
          drivers={drivers}
          selectedDriver={selectedDriver}
          onSelectDriver={setSelectedDriver}
        />
      )}

      {/* ── Recommend tab ── */}
      {activeTab === 'recommend' && (
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <HexRecommendationPanel algorithm={algorithm} />
        </div>
      )}

      {/* ── Settings Sidebar Sheet ── */}
      <AlgorithmSettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
