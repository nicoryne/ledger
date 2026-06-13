import { useState, useEffect } from "react";
import { checkOllama, pullOllamaModel, getSystemMemory, type OllamaStatus, type PullProgressEvent } from "../services/ollama";

export function OllamaSetup({ selectedChatModel, onChangeChatModel }: { selectedChatModel?: string, onChangeChatModel?: (m: string) => void }) {
  const [status, setStatus] = useState<OllamaStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [sysMemory, setSysMemory] = useState<number>(0);

  // Download state per model
  const [downloading, setDownloading] = useState<Record<string, PullProgressEvent>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  const performCheck = async () => {
    setChecking(true);
    try {
      const result = await checkOllama();
      setStatus(result);
    } catch {
      setStatus({ running: false, models: [] });
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    performCheck();
    getSystemMemory().then(setSysMemory).catch(console.error);
    // Poll every 5s while not fully ready
    const interval = setInterval(() => {
      performCheck();
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const hasFastModel = status?.models.some(m => m.startsWith("llama3.2"));
  const hasUltraModel = status?.models.some(m => m.startsWith("gemma3"));
  const hasEdgeModel = status?.models.some(m => m.startsWith("gemma2:2b"));
  const hasEmbedModel = status?.models.some(m => m.startsWith("nomic-embed-text"));
  
  // App is ready if we have embed and at least one chat model (Fast, Ultra, or Edge)
  const isReady = status?.running && hasEmbedModel && (hasFastModel || hasUltraModel || hasEdgeModel);

  const ramGb = sysMemory / (1024 * 1024 * 1024);
  const canRunUltra = ramGb >= 15.0; // Allow 15GB to account for hardware reservations

  const handleDownload = (model: string) => {
    setDownloading(prev => ({ ...prev, [model]: { status: "Starting download..." } }));
    setErrors(prev => { const n = {...prev}; delete n[model]; return n; });

    pullOllamaModel(
      model,
      (progress) => {
        setDownloading(prev => ({ ...prev, [model]: progress }));
      },
      (error) => {
        setDownloading(prev => { const n = {...prev}; delete n[model]; return n; });
        if (error) {
          setErrors(prev => ({ ...prev, [model]: error }));
        } else {
          performCheck();
        }
      }
    );
  };

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      <div className={`p-4 border ${isReady ? 'border-green-500/30 bg-green-500/5' : 'border-amber-500/30 bg-amber-500/5'}`}>
        <div className="flex items-center gap-3 mb-2">
          <div className={`w-2 h-2 rounded-full ${isReady ? 'bg-green-500' : 'bg-amber-500'} ${checking ? 'animate-pulse' : ''}`} />
          <h3 className="font-mono text-xs tracking-wider uppercase">
            Ollama Status: {checking ? "Checking..." : (status?.running ? "Running" : "Starting up...")}
          </h3>
        </div>
        <p className="font-mono text-[10px] text-charcoal/60 dark:text-cream/60">
          Project Ledger runs an embedded AI engine in the background for local privacy.
        </p>
      </div>

      {/* Setup Guide */}
      {!isReady && status?.running && (
        <div className="space-y-4">
          <h4 className="font-mono text-xs font-semibold text-charcoal/80 dark:text-cream/80 uppercase">
            Download Required Models
          </h4>
          
          <div className="space-y-3">
            <ModelDownloadStep 
              number={1} 
              title="Memory Model (nomic-embed-text)" 
              model="nomic-embed-text"
              done={hasEmbedModel}
              progress={downloading["nomic-embed-text"]}
              error={errors["nomic-embed-text"]}
              onDownload={() => handleDownload("nomic-embed-text")}
            />

            <ModelDownloadStep 
              number={2} 
              title="Tier 1: Edge Chat Model (gemma2:2b)" 
              model="gemma2:2b"
              done={hasEdgeModel}
              progress={downloading["gemma2:2b"]}
              error={errors["gemma2:2b"]}
              onDownload={() => handleDownload("gemma2:2b")}
              tooltip="Incredibly efficient Edge model from Google. Extremely low RAM footprint (~1.6GB) with surprisingly high quality."
            />

            <ModelDownloadStep 
              number={3} 
              title="Tier 2: Pro Chat Model (llama3.2:3b)" 
              model="llama3.2:3b"
              done={hasFastModel}
              progress={downloading["llama3.2:3b"]}
              error={errors["llama3.2:3b"]}
              onDownload={() => handleDownload("llama3.2:3b")}
            />

            <ModelDownloadStep 
              number={4} 
              title="Tier 3: Ultra Chat Model (gemma3:12b)" 
              model="gemma3:12b"
              done={hasUltraModel}
              progress={downloading["gemma3:12b"]}
              error={errors["gemma3:12b"]}
              onDownload={() => handleDownload("gemma3:12b")}
              tooltip="Ultra Mode requires at least 16GB of System RAM for optimal performance."
              disabled={!canRunUltra}
              disabledMessage={!canRunUltra ? `Requires 16GB+ RAM (You have ~${Math.round(ramGb)}GB)` : undefined}
            />
          </div>
        </div>
      )}

      {/* Ready State */}
      {isReady && (
        <div className="space-y-6">
          <div className="space-y-2">
            <h4 className="font-mono text-xs font-semibold text-charcoal/80 dark:text-cream/80 uppercase">
              Memory Model
            </h4>
            <div className="font-mono text-[10px] text-charcoal/60 dark:text-cream/60 flex items-center gap-2">
              <span className="text-accent">[OK]</span> nomic-embed-text:latest
            </div>
          </div>
          
          <div className="space-y-2">
             <h4 className="font-mono text-xs font-semibold text-charcoal/80 dark:text-cream/80 uppercase">
              Active Chat Model
            </h4>
            <div className="space-y-2">
                 <button 
                   onClick={() => onChangeChatModel?.("gemma2:2b")}
                   className={`w-full text-left px-4 py-3 font-mono border transition-colors ${selectedChatModel === "gemma2:2b" ? 'border-accent bg-accent/5 text-accent' : 'border-charcoal/10 dark:border-cream/10 text-charcoal/60 dark:text-cream/60 hover:bg-charcoal/5 dark:hover:bg-cream/5'}`}
                 >
                   <div className="flex items-start gap-3">
                     <div className={`mt-1 w-2.5 h-2.5 rounded-full flex-shrink-0 ${selectedChatModel === "gemma2:2b" ? 'bg-accent' : 'border border-charcoal/30 dark:border-cream/30'}`} />
                     <div className="flex flex-col gap-1">
                       <span className="font-medium text-[11px]">Tier 1: Edge Mode (gemma2:2b)</span>
                       <span className="text-[9px] leading-relaxed opacity-60">
                         Highly quantized, hyper-efficient model. Uses less than 2GB RAM while maintaining excellent logic and reasoning capabilities.
                       </span>
                     </div>
                   </div>
                 </button>
              {hasFastModel && (
                 <button 
                   onClick={() => onChangeChatModel?.("llama3.2:3b")}
                   className={`w-full text-left px-4 py-3 font-mono border transition-colors ${selectedChatModel === "llama3.2:3b" ? 'border-accent bg-accent/5 text-accent' : 'border-charcoal/10 dark:border-cream/10 text-charcoal/60 dark:text-cream/60 hover:bg-charcoal/5 dark:hover:bg-cream/5'}`}
                 >
                   <div className="flex items-start gap-3">
                     <div className={`mt-1 w-2.5 h-2.5 rounded-full flex-shrink-0 ${selectedChatModel === "llama3.2:3b" ? 'bg-accent' : 'border border-charcoal/30 dark:border-cream/30'}`} />
                     <div className="flex flex-col gap-1">
                       <span className="font-medium text-[11px]">Tier 2: Pro Mode (llama3.2:3b)</span>
                       <span className="text-[9px] leading-relaxed opacity-60">
                         Extremely fast and lightweight model for quick daily tasks and tool execution. Runs effortlessly on most hardware.
                       </span>
                     </div>
                   </div>
                 </button>
              )}
              {hasUltraModel && (
                 <button 
                   onClick={() => { if (canRunUltra) onChangeChatModel?.("gemma3:12b") }}
                   disabled={!canRunUltra}
                   className={`w-full text-left px-4 py-3 font-mono border transition-colors ${selectedChatModel === "gemma3:12b" ? 'border-accent bg-accent/5 text-accent' : 'border-charcoal/10 dark:border-cream/10 text-charcoal/60 dark:text-cream/60'} ${!canRunUltra ? 'opacity-50 cursor-not-allowed' : 'hover:bg-charcoal/5 dark:hover:bg-cream/5'}`}
                 >
                   <div className="flex items-start gap-3">
                     <div className={`mt-1 w-2.5 h-2.5 rounded-full flex-shrink-0 ${selectedChatModel === "gemma3:12b" ? 'bg-accent' : 'border border-charcoal/30 dark:border-cream/30'}`} />
                     <div className="flex flex-col gap-1 flex-1">
                       <div className="flex items-center gap-2 flex-wrap">
                         <span className="font-medium text-[11px]">Tier 3: Ultra Mode (gemma3:12b)</span>
                         {!canRunUltra && (
                           <span className="text-[9px] text-red-500 whitespace-nowrap bg-red-500/10 px-1.5 py-0.5 rounded border border-red-500/20">
                             Requires 16GB+ RAM (You have ~{Math.round(ramGb)}GB)
                           </span>
                         )}
                       </div>
                       <span className="text-[9px] leading-relaxed opacity-60">
                         Incredibly powerful model for complex reasoning and advanced tasks. Requires a high-end PC with at least 16GB of System RAM for optimal performance.
                       </span>
                     </div>
                   </div>
                 </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ModelDownloadStep({ 
  number, title, model, done, progress, error, onDownload, tooltip, disabled, disabledMessage
}: { 
  number: number; title: string; model: string; done?: boolean; 
  progress?: PullProgressEvent; error?: string; onDownload: () => void;
  tooltip?: string; disabled?: boolean; disabledMessage?: string;
}) {
  const isDownloading = !!progress;
  const percent = progress?.total && progress?.completed ? Math.round((progress.completed / progress.total) * 100) : 0;

  return (
    <div className={`flex gap-4 ${done ? 'opacity-50' : ''} ${disabled ? 'opacity-40 grayscale' : ''}`}>
      <div className="flex-shrink-0 flex items-center justify-center w-6 h-6 border border-charcoal/20 dark:border-cream/20 font-mono text-[10px] mt-0.5 bg-cream dark:bg-charcoal-mid">
        {done ? '[OK]' : number}
      </div>
      <div className="flex-1">
        <div className="font-mono text-xs font-medium text-charcoal/80 dark:text-cream/80 mb-2 flex items-center justify-between">
          <span className="flex items-center gap-2">
            {title}
            {tooltip && (
              <span title={tooltip} className="cursor-help w-4 h-4 rounded-full border border-charcoal/30 dark:border-cream/30 flex items-center justify-center text-[9px]">
                ?
              </span>
            )}
          </span>
          {!done && !isDownloading && (
             <button 
               onClick={onDownload} 
               disabled={disabled}
               className={`px-3 py-1 transition-colors border ${
                 disabled 
                  ? "bg-charcoal/5 dark:bg-cream/5 text-charcoal/40 dark:text-cream/40 border-charcoal/10 cursor-not-allowed" 
                  : "bg-accent/10 hover:bg-accent/20 text-accent border-accent/20"
               }`}
             >
               {disabledMessage || "Download"}
             </button>
          )}
        </div>

        {isDownloading && (
          <div className="space-y-2">
            <div className="h-1 bg-charcoal/10 dark:bg-cream/10 w-full overflow-hidden">
              <div className="h-full bg-accent transition-all duration-300" style={{ width: `${percent}%` }} />
            </div>
            <div className="flex justify-between font-mono text-[10px] text-charcoal/50 dark:text-cream/50">
              <span>{progress.status}</span>
              {percent > 0 && <span>{percent}%</span>}
            </div>
          </div>
        )}

        {error && (
          <div className="font-mono text-[10px] text-red-500 mt-2">
            Error: {error}
          </div>
        )}
      </div>
    </div>
  );
}
