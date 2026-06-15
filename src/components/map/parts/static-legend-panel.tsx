// Legend panel — uses app semantic tokens to match the rest of the UI

export function StaticLegendPanel() {
  return (
    <div
      className="absolute top-4 right-4 z-20 rounded-lg border bg-background shadow-md"
      style={{ minWidth: 170 }}
      aria-label="Map legend"
    >
      {/* Header */}
      <div className="px-3 py-2 border-b">
        <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
          Chú giải
        </p>
      </div>

      <div className="px-3 py-2.5 space-y-3">
        {/* Opportunity score */}
        <div>
          <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1.5">
            Opportunity Score
          </p>
          <div className="space-y-1">
            {[
              { color: '#22c55e', label: 'Thấp (< 50)' },
              { color: '#eab308', label: 'Trung bình (50–75)' },
              { color: '#ef4444', label: 'Cao (> 75)' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-2">
                <span
                  className="flex-shrink-0 w-3.5 h-3.5 rounded"
                  style={{ backgroundColor: item.color, opacity: 0.75 }}
                />
                <span className="text-[11px] text-foreground">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="border-t" />

        {/* Driver status */}
        <div>
          <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1.5">
            Trạng thái tài xế
          </p>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex-shrink-0 w-3 h-3 rounded-full bg-emerald-500" />
              <span className="text-[11px] text-foreground">ONLINE</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="flex-shrink-0 w-3 h-3 rounded-full bg-blue-500" />
              <span className="text-[11px] text-foreground">IN TRIP</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="flex-shrink-0 w-3 h-3 rounded-full bg-muted-foreground/40" />
              <span className="text-[11px] text-foreground">OFFLINE</span>
            </div>
          </div>
        </div>

        <div className="border-t" />

        {/* l10m label */}
        <div>
          <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1">
            Nhãn số (l10m)
          </p>
          <p className="text-[10px] text-muted-foreground leading-relaxed">
            Số chuyến trong 10 phút qua.{' '}
            <span className="text-emerald-600 font-semibold">0</span> = đủ điều
            kiện nhận gợi ý.
          </p>
        </div>

        <div className="border-t" />

        {/* Route */}
        <div>
          <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-1.5">
            Tuyến đường
          </p>
          <div className="flex items-center gap-2">
            <svg width="24" height="8">
              <line
                x1="0"
                y1="4"
                x2="24"
                y2="4"
                stroke="#f97316"
                strokeWidth="2.5"
                strokeDasharray="4 2"
              />
            </svg>
            <span className="text-[11px] text-foreground">Lộ trình gợi ý</span>
          </div>
        </div>
      </div>
    </div>
  );
}
