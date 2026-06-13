import React, { useEffect, useState } from "react";
import { getSystemMemory } from "../services/ollama";

interface HardwareDetectModalProps {
  onComplete: (recommendedModel: string) => void;
  onDismiss: () => void;
}

export function HardwareDetectModal({ onComplete, onDismiss }: HardwareDetectModalProps) {
  const [ramGb, setRamGb] = useState<number | null>(null);
  const [recommendedTier, setRecommendedTier] = useState<"Edge" | "Pro" | "Ultra">("Edge");
  const [recommendedModel, setRecommendedModel] = useState("gemma2:2b");

  useEffect(() => {
    getSystemMemory()
      .then((bytes) => {
        const gb = Math.round(bytes / (1024 * 1024 * 1024));
        setRamGb(gb);
        
        if (gb >= 15.0) {
          setRecommendedTier("Ultra");
          setRecommendedModel("gemma3:12b");
        } else if (gb >= 7.5) {
          setRecommendedTier("Pro");
          setRecommendedModel("llama3.2:3b");
        } else {
          setRecommendedTier("Edge");
          setRecommendedModel("gemma2:2b");
        }
      })
      .catch((err) => {
        console.error("Failed to detect hardware:", err);
        setRamGb(0);
      });
  }, []);

  if (ramGb === null) return null; // Still detecting

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-deep/60 backdrop-blur-sm animate-[fade-in_0.2s_ease-out]">
      <div className="bg-cream dark:bg-charcoal-mid w-full max-w-md border-2 border-accent shadow-2xl relative overflow-hidden animate-[slide-up_0.3s_ease-out]">
        
        {/* Radar Scanner Background Effect */}
        <div className="absolute inset-0 pointer-events-none opacity-5">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_0%,#000_100%)]" />
          <div className="absolute top-1/2 left-1/2 w-[200%] h-[200%] -translate-x-1/2 -translate-y-1/2 border-[1px] border-accent rounded-full animate-[spin_4s_linear_infinite] border-t-transparent border-r-transparent" />
        </div>

        <div className="p-8 relative z-10">
          <div className="flex items-center gap-4 mb-6">
             <div className="w-12 h-12 bg-accent/10 flex items-center justify-center text-accent text-2xl border border-accent/20">
               [PC]
             </div>
             <div>
               <h2 className="font-serif text-xl font-bold text-charcoal dark:text-cream">Hardware Detected</h2>
               <p className="font-mono text-[10px] text-accent uppercase tracking-widest mt-1">System Memory: ~{ramGb}GB</p>
             </div>
          </div>

          <p className="text-sm text-charcoal/80 dark:text-cream/80 mb-6 leading-relaxed">
            Project Ledger runs completely offline using local AI models. Based on your system's RAM, we've determined the optimal AI intelligence tier for your machine.
          </p>

          <div className="bg-charcoal/5 dark:bg-cream/5 border border-charcoal/10 dark:border-cream/10 p-4 mb-8">
            <h3 className="font-mono text-[10px] uppercase tracking-wider text-charcoal/60 dark:text-cream/60 mb-3">Recommended Tier</h3>
            
            <div className="flex items-start gap-3">
              <div className="mt-1 w-3 h-3 rounded-full bg-accent animate-pulse shadow-[0_0_10px_rgba(255,100,50,0.5)]" />
              <div>
                <div className="font-bold text-charcoal dark:text-cream flex items-center gap-2">
                  {recommendedTier} Mode 
                  <span className="font-mono text-[10px] opacity-60 bg-charcoal/10 dark:bg-cream/10 px-1.5 py-0.5 rounded">({recommendedModel})</span>
                </div>
                <p className="text-xs text-charcoal/70 dark:text-cream/70 mt-1">
                  {recommendedTier === "Ultra" && "Maximum reasoning capability. Requires significant hardware power."}
                  {recommendedTier === "Pro" && "Excellent balance of speed, logic, and tool execution."}
                  {recommendedTier === "Edge" && "Extremely fast and lightweight. Perfect for everyday tasks."}
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 font-mono text-xs">
            <button
              onClick={onDismiss}
              className="px-4 py-2 text-charcoal/60 dark:text-cream/60 hover:bg-charcoal/5 dark:hover:bg-cream/5 transition-colors uppercase tracking-wider"
            >
              Skip
            </button>
            <button
              onClick={() => onComplete(recommendedModel)}
              className="px-6 py-2 bg-accent text-cream hover:bg-accent-light transition-colors uppercase tracking-wider shadow-md"
            >
              Apply Recommended
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
