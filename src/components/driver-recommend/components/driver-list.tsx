import { Car, Bike, ChevronRight, Clock } from 'lucide-react';
import type { DriverData } from '@/data/static-dataset';
import { cn } from '@/lib/utils';

/* ── Status dot ─────────────────────────────────────────────────────────────── */
export function StatusDot({ status }: { status: string }) {
  return (
    <span
      className={cn(
        'inline-block w-2 h-2 rounded-full flex-shrink-0',
        status === 'ONLINE' && 'bg-emerald-500',
        status === 'IN_TRIP' && 'bg-blue-500',
        status === 'OFFLINE' && 'bg-muted-foreground/40'
      )}
    />
  );
}

/* ── Driver list item ────────────────────────────────────────────────────────── */
export function DriverListItem({
  driver,
  isSelected,
  onClick,
}: {
  driver: DriverData;
  isSelected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={`driver-item-${driver.driver_id}`}
      className={cn(
        'w-full text-left px-3 py-2.5 rounded-md border transition-colors cursor-pointer',
        isSelected
          ? 'bg-accent border-border shadow-sm'
          : 'bg-background border-transparent hover:bg-muted/60'
      )}
    >
      <div className="flex items-center gap-2.5">
        {/* Vehicle icon */}
        <div className="flex-shrink-0 w-7 h-7 rounded-full bg-muted text-muted-foreground flex items-center justify-center">
          {driver.vehicle_type === 'car' ? (
            <Car className="w-3.5 h-3.5" />
          ) : (
            <Bike className="w-3.5 h-3.5" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-medium text-foreground truncate">
              {driver.name}
            </p>
            <StatusDot status={driver.status} />
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            <p className="text-xs text-muted-foreground font-mono">
              {driver.driver_id}
            </p>
            <span className="text-xs text-muted-foreground">·</span>
            <span className="text-xs text-muted-foreground">
              l10m:{' '}
              <span
                className={
                  driver.l10m_order === 0
                    ? 'text-emerald-600 font-semibold'
                    : 'text-foreground'
                }
              >
                {driver.l10m_order}
              </span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 text-xs text-muted-foreground flex-shrink-0">
          <Clock className="w-3 h-3" />
          <span>{driver.idle_duration}m</span>
        </div>

        {isSelected && (
          <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
        )}
      </div>
    </button>
  );
}
