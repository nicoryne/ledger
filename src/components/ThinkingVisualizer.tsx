import { useState } from "react";

export interface ProcessLog {
  step: string;
  status: "pending" | "active" | "done" | "error";
  details?: string;
}

interface ThinkingVisualizerProps {
  logs: ProcessLog[];
  ragContext?: string;
}

export function ThinkingVisualizer({ logs, ragContext }: ThinkingVisualizerProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);

  if (isCollapsed) {
    return (
      <button 
        onClick={() => setIsCollapsed(false)}
        className="w-10 flex-shrink-0 bg-cream-dark dark:bg-charcoal-light border-l border-charcoal/10 dark:border-cream/10 flex flex-col items-center py-4 cursor-pointer hover:bg-charcoal/5 dark:hover:bg-cream/5 transition-colors"
        aria-label="Expand AI Inspector"
        title="Expand AI Inspector"
      >
        <span className="font-mono text-[10px] text-charcoal/40 dark:text-cream/40 transform -rotate-90 mt-12 whitespace-nowrap tracking-widest uppercase">
          Inspector
        </span>
      </button>
    );
  }

  return (
    <aside className="w-80 flex-shrink-0 flex flex-col h-full bg-cream-dark dark:bg-charcoal-light border-l border-charcoal/10 dark:border-cream/10 transition-all">
      <div className="flex items-center justify-between px-4 py-3 border-b border-charcoal/10 dark:border-cream/10">
        <h2 className="font-mono text-[10px] tracking-widest uppercase text-charcoal/60 dark:text-cream/60">
          AI Inspector
        </h2>
        <button 
          onClick={() => setIsCollapsed(true)}
          className="text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream cursor-pointer font-mono text-[10px]"
        >
          X
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        <div className="space-y-3">
          <h3 className="font-mono text-[10px] tracking-wider uppercase text-charcoal/40 dark:text-cream/40 border-b border-charcoal/10 dark:border-cream/10 pb-2">
            Execution Pipeline
          </h3>
          <div className="space-y-2">
            {logs.length === 0 ? (
              <div className="font-mono text-[10px] text-charcoal/30 dark:text-cream/30 italic">
                Waiting for input...
              </div>
            ) : (
              logs.map((log, idx) => (
                <div key={idx} className="flex items-start gap-3">
                  <div className={`mt-[5px] flex-shrink-0 w-2 h-2 rounded-full ${
                    log.status === 'done' ? 'bg-green-500' :
                    log.status === 'active' ? 'bg-accent animate-pulse' :
                    log.status === 'error' ? 'bg-red-500' :
                    'border border-charcoal/30 dark:border-cream/30'
                  }`} />
                  <div className="flex flex-col flex-1 min-w-0">
                    <span className={`font-mono text-[10px] ${log.status === 'active' ? 'text-accent' : 'text-charcoal/70 dark:text-cream/70'}`}>
                      {log.step}
                    </span>
                    {log.details && (
                      <span className="font-mono text-[9px] text-charcoal/40 dark:text-cream/40 mt-1 whitespace-pre-wrap leading-relaxed">
                        {log.details}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {ragContext && (
          <div className="space-y-3">
            <h3 className="font-mono text-[10px] tracking-wider uppercase text-charcoal/40 dark:text-cream/40 border-b border-charcoal/10 dark:border-cream/10 pb-2">
              Injected Context
            </h3>
            <div className="font-mono text-[9px] leading-relaxed text-charcoal/60 dark:text-cream/60 bg-cream dark:bg-charcoal-mid p-3 rounded border border-charcoal/10 dark:border-cream/10 overflow-x-auto whitespace-pre-wrap max-h-60 overflow-y-auto">
              {ragContext}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
