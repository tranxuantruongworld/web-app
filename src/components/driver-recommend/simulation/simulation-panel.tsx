import { useEffect } from 'react';
import { useSimulationStore } from '@/stores/simulation-store';
import type { SimDriver, PresetName } from '@/stores/simulation-store';
import { ALGORITHM_REGISTRY } from '@/components/driver-recommend/algorithms/registry';
import { ORDER_GENERATOR_REGISTRY } from '@/components/driver-recommend/simulation/algorithms/order-generator/registry';
import {
  Play,
  Pause,
  SkipForward,
  RotateCcw,
  FastForward,
  Download,
  Sun,
  CloudRain,
  CloudLightning,
  Sparkles,
  TrendingUp,
  Clock,
  Compass,
  MapPin,
  HelpCircle,
  ChevronDown,
  Settings,
  Truck,
  DollarSign,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';

export function SimulationPanel() {
  const {
    isRunning,
    isABTestMode,
    drivers,
    currentTick,
    totalRevenue,
    totalOrdersGenerated,
    totalOrdersCompleted,
    totalOrdersCancelled,
    weather,
    repositionAlgorithmId,
    orderGeneratorId,
    abTestSummary,
    config,
    activePreset,
    initSimulation,
    startSimulation,
    pauseSimulation,
    toggleABTestMode,
    setWeather,
    setRepositionAlgorithm,
    setOrderGenerator,
    performStep,
    runABTestSimulation,
    updateConfig,
    loadPreset,
  } = useSimulationStore();

  // Initialize on mount
  useEffect(() => {
    if (drivers.length === 0) {
      initSimulation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tick-by-tick runner when isRunning is true
  useEffect(() => {
    if (isRunning) {
      const interval = setInterval(() => {
        performStep();
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [isRunning, performStep]);

  // Export JSON function
  const handleExportJson = () => {
    try {
      const exportData = drivers.map((d: SimDriver) => ({
        driver_id: d.driver_id,
        name: d.name,
        cohort: d.cohort || 'CONTROL',
        vehicle_type: d.vehicle_type,
        cumulative_orders: d.cumulative_orders,
        cumulative_revenue: d.cumulative_revenue,
        total_idle_ticks: d.total_idle_ticks || 0,
        total_cruising_ticks: d.total_cruising_ticks || 0,
        total_distance_km: parseFloat((d.total_distance_km || 0).toFixed(2)),
        status: d.status,
      }));

      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ab_test_drivers_report_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Xuất file JSON Drivers thành công!');
    } catch (err) {
      console.error(err);
      toast.error('Lỗi khi xuất file JSON!');
    }
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: 'VND',
    }).format(val);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background text-foreground">
      {/* HEADER */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-card/50 backdrop-blur-md">
        <div className="flex flex-col">
          <h2 className="text-base font-semibold tracking-tight flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-indigo-500 animate-pulse" />
            Ride-Hailing Simulator
          </h2>
          <span className="text-xs text-muted-foreground">
            Mô phỏng gọi xe & A/B testing
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant={isRunning ? 'default' : 'secondary'}
            className="text-[10px] px-2 py-0.5"
          >
            Tick: {currentTick}
          </Badge>
          <Badge
            variant={isRunning ? 'destructive' : 'outline'}
            className="text-[10px] px-2 py-0.5 flex items-center gap-1 animate-pulse"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${isRunning ? 'bg-white' : 'bg-amber-500'}`}
            ></span>
            {isRunning ? 'Running' : 'Paused'}
          </Badge>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {/* SIMULATION CONTROLS */}
        <div className="space-y-2">
          <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Điều khiển mô phỏng
          </Label>
          <div className="grid grid-cols-4 gap-2">
            {isRunning ? (
              <Button
                variant="outline"
                size="sm"
                onClick={pauseSimulation}
                className="flex flex-col h-12 gap-1"
              >
                <Pause className="w-4 h-4 text-amber-500" />
                <span className="text-[10px]">Tạm dừng</span>
              </Button>
            ) : (
              <Button
                variant="default"
                size="sm"
                onClick={startSimulation}
                className="flex flex-col h-12 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Play className="w-4 h-4" />
                <span className="text-[10px]">Bắt đầu</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={performStep}
              disabled={isRunning}
              className="flex flex-col h-12 gap-1"
            >
              <SkipForward className="w-4 h-4 text-blue-500" />
              <span className="text-[10px]">1 Tick</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => runABTestSimulation(60)}
              disabled={isRunning}
              className="flex flex-col h-12 gap-1 bg-indigo-50/50 dark:bg-indigo-950/20 hover:bg-indigo-100/50 dark:hover:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800"
              title="Chạy nhanh 60 ticks mô phỏng"
            >
              <FastForward className="w-4 h-4 text-indigo-500" />
              <span className="text-[10px]">Chạy nhanh</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={initSimulation}
              className="flex flex-col h-12 gap-1"
            >
              <RotateCcw className="w-4 h-4 text-red-400" />
              <span className="text-[10px]">Reset</span>
            </Button>
          </div>
        </div>

        {/* PARAMETERS CONFIG */}
        <Card className="border-border bg-card/30 backdrop-blur-sm shadow-sm">
          <CardContent className="p-3.5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex flex-col space-y-0.5">
                <Label htmlFor="ab-test-mode" className="text-sm font-medium">
                  Chế độ thử nghiệm A/B
                </Label>
                <span className="text-[10px] text-muted-foreground">
                  Chia 50/50 Control & Treatment
                </span>
              </div>
              <Switch
                id="ab-test-mode"
                checked={isABTestMode}
                onCheckedChange={toggleABTestMode}
              />
            </div>

            <Separator className="bg-border/60" />

            {/* PRESETS LOADER */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground flex items-center gap-1">
                <Settings className="w-3.5 h-3.5 text-indigo-500" />
                Chọn kịch bản cấu hình nhanh (Preset)
              </Label>
              <Select
                value={activePreset}
                onValueChange={(val) => loadPreset(val as PresetName)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Chọn kịch bản" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="normal" className="text-xs">
                    Ngày thường (Bình thường)
                  </SelectItem>
                  <SelectItem value="rush_hour_rain" className="text-xs">
                    Giờ cao điểm mưa lớn (Nhu cầu cao, Kẹt xe)
                  </SelectItem>
                  <SelectItem value="weekend_night" className="text-xs">
                    Đêm cuối tuần (Đường thông, Tốc độ cao)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Separator className="bg-border/60" />

            {/* WEATHER SELECTOR */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">
                  Thời tiết mô phỏng
                </Label>
                <div className="flex items-center gap-1">
                  {weather === 'sunny' && (
                    <Sun className="w-3.5 h-3.5 text-amber-500" />
                  )}
                  {weather === 'light_rain' && (
                    <CloudRain className="w-3.5 h-3.5 text-blue-400" />
                  )}
                  {weather === 'heavy_rain' && (
                    <CloudLightning className="w-3.5 h-3.5 text-indigo-500" />
                  )}
                  <span className="text-xs font-medium capitalize">
                    {weather.replace('_', ' ')}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(['sunny', 'light_rain', 'heavy_rain'] as const).map((w) => (
                  <Button
                    key={w}
                    variant={weather === w ? 'secondary' : 'ghost'}
                    size="sm"
                    className="h-7 text-[10px] capitalize"
                    onClick={() => setWeather(w)}
                  >
                    {w.replace('_', ' ')}
                  </Button>
                ))}
              </div>
            </div>

            <Separator className="bg-border/60" />

            {/* COLLAPSIBLE ACCORDION FOR CONFIGURATIONS */}
            <div className="space-y-2">
              {/* GROUP 1: DEMAND & ENVIRONMENT */}
              <details
                className="group border border-border/80 rounded-md bg-card/10 overflow-hidden"
                open
              >
                <summary className="flex items-center justify-between px-3 py-2 text-xs font-semibold cursor-pointer select-none hover:bg-card/30 transition-colors list-none">
                  <span className="flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-indigo-500" />
                    Khách hàng & Nhu cầu
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180 text-muted-foreground" />
                </summary>
                <div className="p-3 border-t border-border/40 space-y-4 bg-background/20">
                  <div className="space-y-1.5">
                    <Label className="text-[11px] text-muted-foreground">
                      Thuật toán sinh đơn
                    </Label>
                    <Select
                      value={orderGeneratorId}
                      onValueChange={setOrderGenerator}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Chọn thuật toán sinh đơn" />
                      </SelectTrigger>
                      <SelectContent>
                        {ORDER_GENERATOR_REGISTRY.map((algo) => (
                          <SelectItem
                            key={algo.id}
                            value={algo.id}
                            className="text-xs"
                          >
                            {algo.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] text-muted-foreground">
                        Tần suất đặt xe (orderRate)
                      </Label>
                      <Badge variant="outline" className="text-[9px] px-1 py-0">
                        {config.orderRate.toFixed(1)} / tick
                      </Badge>
                    </div>
                    <Slider
                      value={[config.orderRate]}
                      min={1}
                      max={10}
                      step={0.5}
                      onValueChange={(val) =>
                        updateConfig({ orderRate: val[0] || 3.0 })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] text-muted-foreground">
                        Chờ hủy đơn (orderTimeout)
                      </Label>
                      <Badge variant="outline" className="text-[9px] px-1 py-0">
                        {config.orderTimeoutTicks} ticks
                      </Badge>
                    </div>
                    <Slider
                      value={[config.orderTimeoutTicks]}
                      min={3}
                      max={20}
                      step={1}
                      onValueChange={(val) =>
                        updateConfig({ orderTimeoutTicks: val[0] || 10 })
                      }
                    />
                  </div>
                </div>
              </details>

              {/* GROUP 2: FLEET & COMPLIANCE */}
              <details className="group border border-border/80 rounded-md bg-card/10 overflow-hidden">
                <summary className="flex items-center justify-between px-3 py-2 text-xs font-semibold cursor-pointer select-none hover:bg-card/30 transition-colors list-none">
                  <span className="flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 text-emerald-500" />
                    Đội xe & Tài xế
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180 text-muted-foreground" />
                </summary>
                <div className="p-3 border-t border-border/40 space-y-4 bg-background/20">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] text-muted-foreground">
                        Tỷ lệ tuân thủ gợi ý
                      </Label>
                      <Badge variant="outline" className="text-[9px] px-1 py-0">
                        {Math.round(config.complianceRate * 100)}%
                      </Badge>
                    </div>
                    <Slider
                      value={[config.complianceRate]}
                      min={0}
                      max={1}
                      step={0.05}
                      onValueChange={(val) =>
                        updateConfig({
                          complianceRate: val[0] !== undefined ? val[0] : 0.8,
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] text-muted-foreground">
                        Tỷ lệ tự trôi (Control Group)
                      </Label>
                      <Badge variant="outline" className="text-[9px] px-1 py-0">
                        {Math.round(config.controlDriftProbability * 100)}%
                      </Badge>
                    </div>
                    <Slider
                      value={[config.controlDriftProbability]}
                      min={0}
                      max={1}
                      step={0.05}
                      onValueChange={(val) =>
                        updateConfig({
                          controlDriftProbability:
                            val[0] !== undefined ? val[0] : 0.15,
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] text-muted-foreground">
                        Vận tốc Ô tô (carSpeed)
                      </Label>
                      <Badge variant="outline" className="text-[9px] px-1 py-0">
                        {config.carSpeedKmPerTick.toFixed(2)} km/tick
                      </Badge>
                    </div>
                    <Slider
                      value={[config.carSpeedKmPerTick]}
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      onValueChange={(val) =>
                        updateConfig({ carSpeedKmPerTick: val[0] || 0.5 })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] text-muted-foreground">
                        Vận tốc Xe máy (bikeSpeed)
                      </Label>
                      <Badge variant="outline" className="text-[9px] px-1 py-0">
                        {config.bikeSpeedKmPerTick.toFixed(2)} km/tick
                      </Badge>
                    </div>
                    <Slider
                      value={[config.bikeSpeedKmPerTick]}
                      min={0.05}
                      max={0.8}
                      step={0.05}
                      onValueChange={(val) =>
                        updateConfig({ bikeSpeedKmPerTick: val[0] || 0.25 })
                      }
                    />
                  </div>
                </div>
              </details>

              {/* GROUP 3: POLICY & FINANCE */}
              <details className="group border border-border/80 rounded-md bg-card/10 overflow-hidden">
                <summary className="flex items-center justify-between px-3 py-2 text-xs font-semibold cursor-pointer select-none hover:bg-card/30 transition-colors list-none">
                  <span className="flex items-center gap-1.5">
                    <DollarSign className="w-3.5 h-3.5 text-amber-500" />
                    Điều phối & Giá cước
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180 text-muted-foreground" />
                </summary>
                <div className="p-3 border-t border-border/40 space-y-4 bg-background/20">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] text-muted-foreground">
                        Bán kính ghép đơn tối đa
                      </Label>
                      <Badge variant="outline" className="text-[9px] px-1 py-0">
                        {config.maxDispatchRadiusKm.toFixed(1)} km
                      </Badge>
                    </div>
                    <Slider
                      value={[config.maxDispatchRadiusKm]}
                      min={1.0}
                      max={15.0}
                      step={0.5}
                      onValueChange={(val) =>
                        updateConfig({ maxDispatchRadiusKm: val[0] || 5.0 })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] text-muted-foreground">
                        Giá mở cửa (baseFare)
                      </Label>
                      <Badge variant="outline" className="text-[9px] px-1 py-0">
                        {formatCurrency(config.baseFare)}
                      </Badge>
                    </div>
                    <Slider
                      value={[config.baseFare]}
                      min={5000}
                      max={50000}
                      step={1000}
                      onValueChange={(val) =>
                        updateConfig({ baseFare: val[0] || 20000 })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] text-muted-foreground">
                        Giá cước (farePerKm)
                      </Label>
                      <Badge variant="outline" className="text-[9px] px-1 py-0">
                        {formatCurrency(config.farePerKm)}/km
                      </Badge>
                    </div>
                    <Slider
                      value={[config.farePerKm]}
                      min={5000}
                      max={30000}
                      step={500}
                      onValueChange={(val) =>
                        updateConfig({ farePerKm: val[0] || 12000 })
                      }
                    />
                  </div>
                </div>
              </details>
            </div>

            <Separator className="bg-border/60" />

            {/* ALGORITHM SELECTOR */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">
                Thuật toán Reposition gợi ý
              </Label>
              <Select
                value={repositionAlgorithmId}
                onValueChange={setRepositionAlgorithm}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Chọn thuật toán" />
                </SelectTrigger>
                <SelectContent>
                  {ALGORITHM_REGISTRY.map((algo) => (
                    <SelectItem
                      key={algo.id}
                      value={algo.id}
                      className="text-xs"
                    >
                      {algo.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* REAL-TIME STATS */}
        <div className="space-y-2">
          <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Thống kê mô phỏng hiện tại
          </Label>
          <div className="grid grid-cols-2 gap-2">
            <Card className="p-3 border-border bg-emerald-500/5 dark:bg-emerald-500/10">
              <div className="flex flex-col">
                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                  Doanh thu
                </span>
                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                  {formatCurrency(totalRevenue)}
                </span>
              </div>
            </Card>

            <Card className="p-3 border-border">
              <div className="flex flex-col">
                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <Compass className="w-3.5 h-3.5 text-indigo-500" />
                  Tổng đơn đã tạo
                </span>
                <span className="text-sm font-bold mt-1">
                  {totalOrdersGenerated}
                </span>
              </div>
            </Card>

            <Card className="p-3 border-border">
              <div className="flex flex-col">
                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-emerald-500" />
                  Đơn hoàn thành
                </span>
                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                  {totalOrdersCompleted}
                </span>
              </div>
            </Card>

            <Card className="p-3 border-border">
              <div className="flex flex-col">
                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-red-500" />
                  Đơn bị hủy (Trễ)
                </span>
                <span className="text-sm font-bold text-rose-500 mt-1">
                  {totalOrdersCancelled}
                </span>
              </div>
            </Card>
          </div>
        </div>

        {/* AB TEST PERFORMANCE REPORT */}
        {isABTestMode && abTestSummary && (
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
              Báo cáo hiệu năng A/B Test
              <Badge
                variant="secondary"
                className="text-[9px] px-1.5 py-0 font-normal"
              >
                Chạy {abTestSummary.ticksRun} Ticks
              </Badge>
            </Label>

            <Card className="border-indigo-100 dark:border-indigo-950 overflow-hidden bg-indigo-50/20 dark:bg-indigo-950/5">
              <div className="grid grid-cols-3 text-[10px] font-semibold text-muted-foreground border-b border-indigo-100/60 dark:border-indigo-950/60 px-3 py-2 bg-indigo-100/20 dark:bg-indigo-950/10">
                <span>Chỉ số TB / Xe</span>
                <span className="text-center text-emerald-600 dark:text-emerald-400">
                  Control (Không Repos)
                </span>
                <span className="text-center text-indigo-600 dark:text-indigo-400">
                  Treatment (Repos)
                </span>
              </div>
              <div className="divide-y divide-indigo-100/40 dark:divide-indigo-950/40 text-[11px] px-3 py-1.5">
                {/* Doanh thu */}
                <div className="grid grid-cols-3 py-1.5 items-center">
                  <span className="font-medium">Doanh thu TB</span>
                  <span className="text-center font-semibold text-slate-700 dark:text-slate-300">
                    {formatCurrency(
                      Math.round(abTestSummary.control.avgRevenue)
                    )}
                  </span>
                  <span className="text-center font-bold text-indigo-600 dark:text-indigo-400">
                    {formatCurrency(
                      Math.round(abTestSummary.treatment.avgRevenue)
                    )}
                  </span>
                </div>

                {/* Đơn hoàn thành */}
                <div className="grid grid-cols-3 py-1.5 items-center">
                  <span className="font-medium">Đơn hoàn thành</span>
                  <span className="text-center text-slate-700 dark:text-slate-300">
                    {abTestSummary.control.avgOrdersCompleted.toFixed(2)}
                  </span>
                  <span className="text-center font-semibold text-indigo-600 dark:text-indigo-400">
                    {abTestSummary.treatment.avgOrdersCompleted.toFixed(2)}
                  </span>
                </div>

                {/* Thời gian rảnh */}
                <div className="grid grid-cols-3 py-1.5 items-center">
                  <span className="font-medium">Thời gian rảnh (ticks)</span>
                  <span className="text-center text-slate-700 dark:text-slate-300">
                    {abTestSummary.control.avgIdleTicks.toFixed(1)}
                  </span>
                  <span className="text-center font-semibold text-emerald-600 dark:text-emerald-400">
                    {abTestSummary.treatment.avgIdleTicks.toFixed(1)}
                  </span>
                </div>

                {/* Thời gian Cruising */}
                <div className="grid grid-cols-3 py-1.5 items-center">
                  <span className="font-medium">Cruising (ticks)</span>
                  <span className="text-center text-slate-700 dark:text-slate-300">
                    {abTestSummary.control.avgCruisingTicks.toFixed(1)}
                  </span>
                  <span className="text-center text-indigo-600 dark:text-indigo-400">
                    {abTestSummary.treatment.avgCruisingTicks.toFixed(1)}
                  </span>
                </div>

                {/* Quãng đường di chuyển */}
                <div className="grid grid-cols-3 py-1.5 items-center">
                  <span className="font-medium">Quãng đường (km)</span>
                  <span className="text-center text-slate-700 dark:text-slate-300">
                    {abTestSummary.control.avgDistanceKm.toFixed(2)} km
                  </span>
                  <span className="text-center font-semibold text-slate-700 dark:text-slate-300">
                    {abTestSummary.treatment.avgDistanceKm.toFixed(2)} km
                  </span>
                </div>

                {/* Doanh thu / KM */}
                <div className="grid grid-cols-3 py-2 items-center bg-indigo-100/10 dark:bg-indigo-950/5">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    Doanh thu / km
                  </span>
                  <span className="text-center font-semibold text-slate-700 dark:text-slate-300">
                    {formatCurrency(
                      abTestSummary.control.avgDistanceKm > 0
                        ? Math.round(
                            abTestSummary.control.avgRevenue /
                              abTestSummary.control.avgDistanceKm
                          )
                        : 0
                    )}
                  </span>
                  <span className="text-center font-bold text-emerald-600 dark:text-emerald-400 text-xs">
                    {formatCurrency(
                      abTestSummary.treatment.avgDistanceKm > 0
                        ? Math.round(
                            abTestSummary.treatment.avgRevenue /
                              abTestSummary.treatment.avgDistanceKm
                          )
                        : 0
                    )}
                  </span>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* EXPORT DATA FOOTER */}
      <div className="p-3.5 border-t border-border bg-card/60 backdrop-blur-md flex items-center justify-between">
        <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
          <HelpCircle className="w-3.5 h-3.5 text-muted-foreground/60" />
          <span>
            A/B test: Treatment dùng {repositionAlgorithmId.toUpperCase()}
          </span>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={handleExportJson}
          className="h-8 gap-1.5 text-xs text-indigo-600 border-indigo-200 hover:bg-indigo-50 dark:text-indigo-400 dark:border-indigo-950"
        >
          <Download className="w-3.5 h-3.5" />
          Xuất JSON Drivers
        </Button>
      </div>
    </div>
  );
}
