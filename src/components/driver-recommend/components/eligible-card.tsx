import { ChevronRight, MapPin } from 'lucide-react';
import type { HexRecommendation } from '@/components/driver-recommend/algorithms/index';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

/* ── Status badge ─────────────────────────────────────────────────────────── */
function StatusBadge({ status }: { status: string }) {
  if (status === 'ONLINE')
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        ONLINE
      </span>
    );
  if (status === 'IN_TRIP')
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-600">
        <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
        IN TRIP
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground">
      <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40" />
      OFFLINE
    </span>
  );
}

/* ── Eligible driver card ─────────────────────────────────────────────────── */
export function EligibleDriverCard({
  rec,
  isSelected,
  onClick,
}: {
  rec: HexRecommendation;
  isSelected: boolean;
  onClick: () => void;
}) {
  const { driver, targetHex, score, eta_min } = rec;
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={`hex-rec-${driver.driver_id}`}
      className={cn(
        'w-full text-left px-3 py-2.5 rounded-md border transition-colors cursor-pointer',
        isSelected
          ? 'bg-accent border-border shadow-sm'
          : 'bg-background border-transparent hover:bg-muted/60'
      )}
    >
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-medium text-foreground truncate">
              {driver.name}
            </p>
            <StatusBadge status={driver.status} />
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="text-xs text-muted-foreground font-mono">
              {driver.driver_id}
            </span>
            <span className="text-xs text-muted-foreground">·</span>
            <span className="text-xs text-muted-foreground">
              l10m: <span className="text-emerald-600 font-semibold">0</span>
            </span>
          </div>
        </div>

        <div className="flex-shrink-0 text-right">
          <p className="text-xs font-semibold text-foreground">{score}pts</p>
          <p className="text-xs text-muted-foreground">{eta_min}m ETA</p>
        </div>

        {isSelected ? (
          <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        ) : null}
      </div>

      {/* Target hex — shown when selected */}
      {isSelected && (
        <div className="mt-2 flex items-center gap-1.5 pl-0">
          <MapPin className="w-3 h-3 text-muted-foreground flex-shrink-0" />
          <span className="text-xs font-mono text-muted-foreground truncate">
            {targetHex.hex_id.slice(0, 14)}…
          </span>
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 ml-auto">
            {targetHex.opportunity_score}/100
          </Badge>
        </div>
      )}
    </button>
  );
}
