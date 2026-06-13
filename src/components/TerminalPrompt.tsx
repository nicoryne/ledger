import { useState, useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "../services/credentials";

interface SandboxRequestEvent {
  id: string;
  tool_name: string;
  danger_level: string;
  details: string;
}

export function TerminalPrompt() {
  const [request, setRequest] = useState<SandboxRequestEvent | null>(null);

  useEffect(() => {
    if (!isTauri()) return;

    let unlisten: (() => void) | undefined;
    
    listen<SandboxRequestEvent>("sandbox-approval-request", (event) => {
      setRequest(event.payload);
    }).then((un) => {
      unlisten = un;
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const handleResponse = async (approved: boolean) => {
    if (!request) return;
    try {
      await invoke("approve_sandbox", { id: request.id, approved });
    } catch (e) {
      console.error("Failed to approve sandbox request:", e);
    }
    setRequest(null);
  };

  if (!request) return null;

  return (
    <>
      <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
        <div className="bg-charcoal-deep border border-red-500/30 max-w-lg w-full shadow-2xl overflow-hidden animate-[fade-in_0.2s_ease-out]">
          
          {/* Header */}
          <div className="bg-red-500/10 border-b border-red-500/20 px-6 py-4 flex items-center gap-3">
            <span className="text-red-500 text-xl font-bold">!</span>
            <div>
              <h3 className="font-mono text-red-500 font-bold tracking-wider text-sm">SECURITY CLEARANCE REQUIRED</h3>
              <p className="font-mono text-[10px] tracking-widest text-red-400/70 uppercase">Danger Level: {request.danger_level}</p>
            </div>
          </div>

          {/* Body */}
          <div className="p-6">
            <p className="font-serif text-cream/90 text-lg mb-4">
              Project Ledger is attempting to execute a powerful local action. Do you authorize this action?
            </p>
            
            <div className="bg-black/50 border border-charcoal/30 p-4 font-mono text-sm text-cream/80 mb-6 break-all">
              <div className="text-red-400 mb-1 tracking-wider text-xs">Action: {request.tool_name}</div>
              <div className="text-cream">{request.details}</div>
            </div>

            <div className="flex gap-4">
              <button
                onClick={() => handleResponse(false)}
                className="flex-1 px-4 py-3 border border-charcoal-light bg-charcoal text-cream font-mono text-sm hover:bg-charcoal-light transition-colors uppercase tracking-widest"
              >
                Deny
              </button>
              <button
                onClick={() => handleResponse(true)}
                className="flex-1 px-4 py-3 border border-red-500 bg-red-500/20 text-red-400 font-mono text-sm hover:bg-red-500 hover:text-white transition-colors uppercase tracking-widest font-bold"
              >
                Authorize
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
