import { useState, useCallback } from 'react';
import { SlidersHorizontal, X, CheckCircle2, Circle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { useDriverStore } from '@/stores/driver-store';
import { useActiveAlgorithm } from '@/hooks/use-active-algorithm';
import { ALGORITHM_REGISTRY } from '@/components/driver-recommend/algorithms/registry';
import type {
  AlgorithmConfig,
  ConfigFieldSchema,
  RecommendationAlgorithm,
} from '@/components/driver-recommend/algorithms/index';
import { cn } from '@/lib/utils';
import { ETA_REGISTRY } from './distance/eta-calculator';

// ─── Config field renderers ────────────────────────────────────────────────────

function SliderField({
  field,
  value,
  onChange,
}: {
  field: Extract<ConfigFieldSchema, { type: 'slider' }>;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-foreground">
          {field.label}
        </label>
        <Badge variant="secondary" className="text-xs font-mono px-2">
          {value}
        </Badge>
      </div>
      {field.description && (
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          {field.description}
        </p>
      )}
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-muted-foreground w-4 text-center">
          {field.min}
        </span>
        <input
          type="range"
          min={field.min}
          max={field.max}
          step={field.step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1 h-1.5 appearance-none rounded-full bg-muted accent-primary cursor-pointer"
        />
        <span className="text-[10px] text-muted-foreground w-4 text-center">
          {field.max}
        </span>
      </div>
    </div>
  );
}

function SelectField({
  field,
  value,
  onChange,
}: {
  field: Extract<ConfigFieldSchema, { type: 'select' }>;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-xs font-medium text-foreground">
        {field.label}
      </label>
      {field.description && (
        <p className="text-[11px] text-muted-foreground">{field.description}</p>
      )}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full text-xs rounded-md border bg-background px-2.5 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
      >
        {field.options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// ─── Algorithm config section ──────────────────────────────────────────────────

function AlgorithmConfigSection({
  algorithm,
  localConfig,
  onConfigChange,
}: {
  algorithm: RecommendationAlgorithm;
  localConfig: AlgorithmConfig;
  onConfigChange: (id: string, value: number | string) => void;
}) {
  if (algorithm.configSchema.length === 0) {
    return (
      <p className="text-xs text-muted-foreground italic">
        Thuật toán này không có tham số có thể cấu hình.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {algorithm.configSchema.map((field) => {
        const currentValue =
          localConfig[field.id] !== undefined
            ? localConfig[field.id]!
            : field.defaultValue;

        if (field.type === 'slider') {
          return (
            <SliderField
              key={field.id}
              field={field}
              value={currentValue as number}
              onChange={(v) => onConfigChange(field.id, v)}
            />
          );
        }
        if (field.type === 'select') {
          return (
            <SelectField
              key={field.id}
              field={field}
              value={currentValue as string}
              onChange={(v) => onConfigChange(field.id, v)}
            />
          );
        }
        return null;
      })}
    </div>
  );
}

// ─── Algorithm selector ────────────────────────────────────────────────────────

function AlgorithmSelector({
  activeId,
  onSelect,
}: {
  activeId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="space-y-2">
      {ALGORITHM_REGISTRY.map((algo) => {
        const isActive = algo.id === activeId;
        return (
          <button
            key={algo.id}
            type="button"
            onClick={() => onSelect(algo.id)}
            className={cn(
              'w-full text-left px-3 py-2.5 rounded-md border transition-colors',
              isActive
                ? 'bg-accent border-border shadow-sm'
                : 'bg-background border-transparent hover:bg-muted/60'
            )}
          >
            <div className="flex items-center gap-2.5">
              {isActive ? (
                <CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0" />
              ) : (
                <Circle className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {algo.name}
                </p>
                {algo.description && (
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                    {algo.description}
                  </p>
                )}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

// ─── Main sheet ────────────────────────────────────────────────────────────────

interface AlgorithmSettingsSheetProps {
  open: boolean;
  onClose: () => void;
}

export function AlgorithmSettingsSheet({
  open,
  onClose,
}: AlgorithmSettingsSheetProps) {
  const activeAlgorithmId = useDriverStore((s) => s.activeAlgorithmId);
  const algorithmConfigs = useDriverStore((s) => s.algorithmConfigs);
  const setActiveAlgorithm = useDriverStore((s) => s.setActiveAlgorithm);
  const updateAlgorithmConfig = useDriverStore((s) => s.updateAlgorithmConfig);
  const activeAlgorithm = useActiveAlgorithm();
  const etaMethod = useDriverStore((s) => s.etaMethod);
  const setEtaMethod = useDriverStore((s) => s.setEtaMethod);

  // Local draft config cho thuật toán đang active — chỉ apply khi user thay đổi
  const [draftConfig, setDraftConfig] = useState<AlgorithmConfig>(() => {
    const stored = algorithmConfigs[activeAlgorithmId] ?? {};
    const merged: AlgorithmConfig = {};
    for (const f of activeAlgorithm.configSchema) {
      merged[f.id] =
        stored[f.id] !== undefined ? stored[f.id]! : f.defaultValue;
    }
    return merged;
  });

  // Khi đổi thuật toán, reset draft về config hiện tại của thuật toán đó
  const handleSelectAlgorithm = useCallback(
    (id: string) => {
      setActiveAlgorithm(id);
      const base = ALGORITHM_REGISTRY.find((a) => a.id === id)!;
      const stored = algorithmConfigs[id] ?? {};
      const merged: AlgorithmConfig = {};
      for (const f of base.configSchema) {
        merged[f.id] =
          stored[f.id] !== undefined ? stored[f.id]! : f.defaultValue;
      }
      setDraftConfig(merged);
    },
    [setActiveAlgorithm, algorithmConfigs]
  );

  // Cập nhật một field trong draft
  const handleConfigChange = useCallback(
    (fieldId: string, value: number | string) => {
      const next = { ...draftConfig, [fieldId]: value };
      setDraftConfig(next);
      // Apply ngay lập tức (live preview)
      updateAlgorithmConfig(activeAlgorithmId, next);
    },
    [draftConfig, activeAlgorithmId, updateAlgorithmConfig]
  );

  // Reset config về default
  const handleReset = useCallback(() => {
    const defaults: AlgorithmConfig = {};
    for (const f of activeAlgorithm.configSchema) {
      defaults[f.id] = f.defaultValue;
    }
    setDraftConfig(defaults);
    updateAlgorithmConfig(activeAlgorithmId, defaults);
  }, [activeAlgorithm, activeAlgorithmId, updateAlgorithmConfig]);

  return (
    <Sheet open={open} modal={false}>
      <SheetContent
        side="right"
        className="w-[320px] pb-6 sm:max-w-[unset] max-h-screen overflow-y-auto flex flex-col gap-0 p-0"
      >
        <SheetHeader className="flex flex-row items-center justify-between px-4 py-3 border-b shrink-0">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-muted-foreground" />
            <SheetTitle className="text-sm">Cài đặt thuật toán</SheetTitle>
          </div>
          <SheetDescription className="sr-only">
            Chọn và cấu hình thuật toán recommend
          </SheetDescription>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-7 w-7"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {/* ── Algorithm selection ── */}
          <div className="space-y-2">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
              Thuật toán
            </p>
            <AlgorithmSelector
              activeId={activeAlgorithmId}
              onSelect={handleSelectAlgorithm}
            />
          </div>

          <Separator />

          {/* ── ETA Method Selection ── */}
          <div className="space-y-3">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
              Phương thức tính ETA
            </p>
            <div className="space-y-1.5">
              <select
                value={etaMethod}
                onChange={(e) => setEtaMethod(e.target.value)}
                className="w-full text-xs rounded-md border bg-background px-2.5 py-1.5 text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                {ETA_REGISTRY.map((algo) => (
                  <option key={algo.id} value={algo.id}>
                    {algo.name}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-muted-foreground leading-normal">
                {ETA_REGISTRY.find((a) => a.id === etaMethod)?.description}
              </p>
            </div>
          </div>

          <Separator />

          {/* ── Config for active algorithm ── */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                Tham số — {activeAlgorithm.name}
              </p>
              {activeAlgorithm.configSchema.length > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-[10px] text-muted-foreground hover:text-foreground transition-colors underline-offset-2 hover:underline"
                >
                  Đặt lại mặc định
                </button>
              )}
            </div>
            <AlgorithmConfigSection
              algorithm={activeAlgorithm}
              localConfig={draftConfig}
              onConfigChange={handleConfigChange}
            />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
