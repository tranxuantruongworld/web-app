import { Bot, Loader2, Zap } from 'lucide-react';

/* ── Minimal markdown renderer: bolds **text**, handles \n ── */
function renderMarkdown(text: string) {
  return text.split('\n').map((line, li, arr) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    const rendered = parts.map((part, pi) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <strong key={pi} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      ) : (
        <span key={pi}>{part}</span>
      )
    );
    return (
      <span key={li}>
        {rendered}
        {li < arr.length - 1 && <br />}
      </span>
    );
  });
}

/* ── LLM streaming text panel ─────────────────────────────────────────────── */
export function LLMStreamPanel({
  text,
  isStreaming,
  isEmpty,
}: {
  text: string;
  isStreaming: boolean;
  isEmpty: boolean;
}) {
  if (isEmpty) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-center py-8">
        <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
          <Bot className="w-5 h-5 text-muted-foreground" />
        </div>
        <div>
          <p className="text-sm font-medium text-foreground">
            Recommendation Engine
          </p>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            Chọn một tài xế đủ điều kiện để xem
            <br />
            lý do gợi ý điểm di chuyển.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-2 mb-2">
        <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
          <Bot className="w-3.5 h-3.5 text-muted-foreground" />
        </div>
        <span className="text-xs font-semibold text-foreground">Phân tích</span>
        {isStreaming ? (
          <Loader2 className="w-3 h-3 text-muted-foreground animate-spin ml-auto" />
        ) : (
          <Zap className="w-3 h-3 text-emerald-500 ml-auto" />
        )}
      </div>

      {/* Streamed text */}
      <div className="rounded-md border bg-muted/40 p-3 text-sm leading-relaxed text-foreground min-h-[100px]">
        {renderMarkdown(text)}
        {isStreaming && (
          <span className="inline-block w-0.5 h-3.5 bg-foreground/60 ml-0.5 animate-pulse" />
        )}
      </div>
    </div>
  );
}
