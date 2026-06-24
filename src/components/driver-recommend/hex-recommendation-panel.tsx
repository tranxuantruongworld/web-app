import { useMemo } from 'react';
import { WifiOff } from 'lucide-react';
import { useDriverStore } from '@/stores/driver-store';
import { useHexRecommendation } from '@/hooks/use-hex-recommendation';
import type { RecommendationAlgorithm } from '@/components/driver-recommend/algorithms/index';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { EligibleDriverCard } from './components/eligible-card';
import { LLMStreamPanel } from './components/llm-stream';
import type { HexRecommendation } from './algorithms/index';
import { useResolvedEtas } from './distance/use-resolved-etas';

interface HexRecommendationPanelProps {
  algorithm: RecommendationAlgorithm;
}

export function HexRecommendationPanel({
  algorithm,
}: HexRecommendationPanelProps) {
  const staticDataset = useDriverStore((state) => state.staticDataset);
  const { drivers, hexes } = staticDataset;

  const recommendations = useMemo(
    () => algorithm.buildRecommendations(drivers, hexes),
    [algorithm, drivers, hexes]
  );

  useResolvedEtas(recommendations);

  const {
    selectedRec,
    streamedText,
    isStreaming,
    triggerStream,
    setSelectedRec,
  } = useHexRecommendation(algorithm);

  function handleSelect(rec: HexRecommendation) {
    if (selectedRec?.driver.driver_id === rec.driver.driver_id) {
      setSelectedRec(null);
    } else {
      triggerStream(rec);
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 border-b">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Recommendations
        </span>
        <Badge variant="secondary" className="ml-auto text-xs">
          {recommendations.length} đủ điều kiện
        </Badge>
      </div>

      {/* Eligible drivers list */}
      <div
        className="overflow-y-auto px-2 py-2 space-y-1 border-b"
        style={{ flex: '0 0 auto', maxHeight: '45%' }}
      >
        {recommendations.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
            <WifiOff className="w-5 h-5 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">
              Không có tài xế ONLINE với l10m_order = 0
            </p>
          </div>
        ) : (
          recommendations.map((rec) => (
            <EligibleDriverCard
              key={rec.driver.driver_id}
              rec={rec}
              isSelected={
                selectedRec?.driver.driver_id === rec.driver.driver_id
              }
              onClick={() => handleSelect(rec)}
            />
          ))
        )}
      </div>

      <Separator />

      {/* Reason text panel */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        <LLMStreamPanel
          text={streamedText}
          isStreaming={isStreaming}
          isEmpty={!selectedRec}
        />
      </div>
    </div>
  );
}
