import { useState, useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { isTauri } from "../services/credentials";

interface AgentLog {
  agent_id: string;
  step: string;
  status: string;
}

interface AgentEvent {
  agent_id: string;
  prompt: string;
  parent_id?: string;
  result_conversation_id: string | null;
}

interface ActiveAgent {
  id: string;
  prompt: string;
  status: "running" | "completed" | "error";
  logs: string[];
  resultId: string | null;
  parentId?: string;
}

interface AgentPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenConversation: (id: string) => void;
}

export function AgentPanel({ isOpen, onClose, onOpenConversation }: AgentPanelProps) {
  const [agents, setAgents] = useState<ActiveAgent[]>([]);

  useEffect(() => {
    if (!isTauri()) return;

    let unlistenSpawn: (() => void) | undefined;
    let unlistenLog: (() => void) | undefined;
    let unlistenComplete: (() => void) | undefined;

    const setupListeners = async () => {
      unlistenSpawn = await listen<AgentEvent>("agent-spawned", (e) => {
        setAgents((prev) => {
          if (prev.find(a => a.id === e.payload.agent_id)) return prev;
          return [{
            id: e.payload.agent_id,
            prompt: e.payload.prompt,
            status: "running",
            logs: ["Agent Spawned"],
            resultId: null,
            parentId: e.payload.parent_id
          }, ...prev];
        });
      });

      unlistenLog = await listen<AgentLog>("agent-log", (e) => {
        setAgents((prev) => prev.map(a => {
          if (a.id === e.payload.agent_id) {
            return {
              ...a,
              logs: [...a.logs, e.payload.step],
              status: e.payload.status === "error" ? "error" : a.status
            };
          }
          return a;
        }));
      });

      unlistenComplete = await listen<AgentEvent>("agent-complete", (e) => {
        setAgents((prev) => prev.map(a => {
          if (a.id === e.payload.agent_id) {
            return {
              ...a,
              status: "completed",
              logs: [...a.logs, "Done."],
              resultId: e.payload.result_conversation_id
            };
          }
          return a;
        }));
      });
    };

    setupListeners();

    return () => {
      if (unlistenSpawn) unlistenSpawn();
      if (unlistenLog) unlistenLog();
      if (unlistenComplete) unlistenComplete();
    };
  }, []);

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-charcoal/20 dark:bg-black/40 z-30 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Panel */}
      <aside
        id="agent-panel"
        className={`
          fixed top-0 right-0 h-full w-80
          bg-cream dark:bg-charcoal-mid
          border-l border-charcoal/15 dark:border-cream/10
          z-40
          transition-all duration-300 ease-out
          overflow-hidden
          ${isOpen ? "translate-x-0 visible opacity-100" : "translate-x-full invisible opacity-0 pointer-events-none"}
          flex flex-col
        `}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-deep">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs tracking-[0.25em] uppercase text-charcoal/60 dark:text-cream/60">
                Active Agents
            </span>
            {agents.some(a => a.status === "running") && (
                <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="font-mono text-sm text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream transition-colors cursor-pointer"
            aria-label="Close panel"
          >
            X
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {(() => {
            const rootAgents = agents.filter(a => !a.parentId);
            
            const renderAgent = (agent: ActiveAgent, depth: number = 0) => {
              const children = agents.filter(a => a.parentId === agent.id);
              return (
                <div key={agent.id} className={`${depth > 0 ? "ml-4 border-l-2 border-charcoal/10 dark:border-cream/10 pl-4 mt-3" : "mt-4"}`}>
                  <div 
                    className={`
                        border p-3 flex flex-col gap-2 transition-colors
                        ${agent.status === 'running' ? 'border-accent/30 bg-accent/5' : 
                          agent.status === 'completed' ? 'border-green-500/30 bg-green-500/5' : 
                          'border-red-500/30 bg-red-500/5'}
                    `}
                  >
                    <div className="flex items-center gap-2">
                      {depth > 0 && <span className="font-mono text-[8px] tracking-widest uppercase bg-charcoal/10 dark:bg-cream/10 px-1.5 py-0.5 text-charcoal/60 dark:text-cream/60">Sub-Agent</span>}
                      <h4 className="font-mono text-xs text-charcoal/80 dark:text-cream/80 truncate font-semibold" title={agent.prompt}>
                          {agent.prompt}
                      </h4>
                    </div>
                    
                    <div className="flex-1 bg-charcoal/5 dark:bg-cream/5 p-2 font-mono text-[10px] text-charcoal/60 dark:text-cream/60 h-24 overflow-y-auto">
                        {agent.logs.map((l, i) => (
                            <div key={i} className="mb-1 leading-tight">{l}</div>
                        ))}
                        {agent.status === "running" && (
                            <div className="animate-pulse">_</div>
                        )}
                    </div>

                    {agent.status === "completed" && agent.resultId && (
                        <button 
                            onClick={() => {
                                onOpenConversation(agent.resultId!);
                                onClose();
                            }}
                            className="font-mono text-[10px] tracking-wider uppercase border border-green-500/50 text-green-600 dark:text-green-400 py-1.5 hover:bg-green-500/10 cursor-pointer transition-colors"
                        >
                            View Report
                        </button>
                    )}
                  </div>
                  {/* Render children recursively */}
                  {children.map(child => renderAgent(child, depth + 1))}
                </div>
              );
            };

            return agents.length === 0 ? (
              <div className="h-32 flex items-center justify-center">
                <p className="font-mono text-xs text-charcoal/30 dark:text-cream/30 text-center">
                  No active background tasks.<br/>
                  Try typing <code>/bg</code> in chat.
                </p>
              </div>
            ) : (
              rootAgents.map(root => renderAgent(root, 0))
            );
          })()}
        </div>
      </aside>
    </>
  );
}
