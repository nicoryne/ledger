import { useState, useEffect, useCallback } from 'react';
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  Node,
  Edge,
  BackgroundVariant,
  Handle,
  Position,
  useReactFlow
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "../services/credentials";
import { FeatureHelpModal } from "./FeatureHelpModal";

// --- CUSTOM NODES ---

function AgentNodeComponent({ id, data }: { id: string, data: any }) {
  const { prompt, status, logs } = data;
  const { setNodes, setEdges } = useReactFlow();

  const handleDelete = () => {
    setNodes((nds) => nds.filter((n) => n.id !== id));
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
  };

  return (
    <div className={`w-80 border p-3 flex flex-col gap-2 bg-cream-dark dark:bg-charcoal-mid transition-colors shadow-2xl rounded-none
        ${status === 'running' ? 'border-accent/50 shadow-accent/10' : 
          status === 'completed' ? 'border-green-500/50 shadow-green-500/10' : 
          'border-charcoal/20 dark:border-cream/20 shadow-black/5'}
    `}>
      <Handle type="target" position={Position.Left} className="w-1.5 h-3 rounded-none bg-charcoal dark:bg-cream border-none -ml-0.5" />
      
      <div className="flex items-center gap-2 border-b border-charcoal/10 dark:border-cream/10 pb-2">
        <span className={`font-mono text-[8px] tracking-widest uppercase px-1.5 py-0.5 ${status === 'running' ? 'bg-accent text-cream' : 'bg-charcoal/10 dark:bg-cream/10 text-charcoal/60 dark:text-cream/60'}`}>
          {status === 'running' ? 'RUNNING' : status === 'completed' ? 'DONE' : 'AGENT'}
        </span>
        <h4 className="font-mono text-xs text-charcoal dark:text-cream truncate font-bold flex-1" title={prompt}>
            {prompt}
        </h4>
        <button 
          onClick={handleDelete}
          className="text-charcoal/40 dark:text-cream/40 hover:text-red-500 transition-colors cursor-pointer text-xs p-1"
          title="Delete Node"
        >
          &times;
        </button>
      </div>
      
      <div className="flex-1 bg-cream dark:bg-charcoal-deep border border-charcoal/5 dark:border-cream/5 p-2 font-mono text-[10px] text-charcoal/70 dark:text-cream/70 h-32 overflow-y-auto custom-scrollbar flex flex-col justify-end">
          <div className="mt-auto">
            {logs.slice(-10).map((l: string, i: number) => (
                <div key={i} className="mb-1 leading-tight">{l}</div>
            ))}
            {status === "running" && (
                <div className="animate-pulse">_</div>
            )}
          </div>
      </div>
      
      <Handle type="source" position={Position.Right} className="w-1.5 h-3 rounded-none bg-charcoal dark:bg-cream border-none -mr-0.5" />
    </div>
  );
}

function ChatNodeComponent() {
  const [prompt, setPrompt] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!prompt.trim() || !isTauri()) return;
    setIsSubmitting(true);
    try {
      await invoke("spawn_background_agent", { prompt: prompt.trim() });
      setPrompt("");
    } catch (e) {
      console.error("Failed to spawn agent:", e);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-80 border border-charcoal/20 dark:border-cream/20 bg-cream-dark dark:bg-charcoal-mid shadow-2xl p-4 flex flex-col gap-3 rounded-none">
       <div className="flex items-center gap-2 border-b border-charcoal/10 dark:border-cream/10 pb-2">
         <span className="font-mono text-[8px] tracking-widest uppercase bg-accent text-cream px-1.5 py-0.5">
           Commander
         </span>
         <h4 className="font-mono text-xs text-charcoal dark:text-cream font-bold tracking-widest uppercase">
            Swarm Interface
         </h4>
       </div>
       <textarea 
         value={prompt}
         onChange={e => setPrompt(e.target.value)}
         placeholder="Type a swarm command... (e.g. 'Research X and spawn a writer')"
         className="w-full bg-cream dark:bg-charcoal-deep border border-charcoal/10 dark:border-cream/10 p-2 font-mono text-[10px] text-charcoal dark:text-cream resize-none h-24 focus:outline-none focus:border-accent custom-scrollbar placeholder:text-charcoal/30 dark:placeholder:text-cream/30"
         onKeyDown={e => {
           if (e.key === 'Enter' && !e.shiftKey) {
             e.preventDefault();
             handleSubmit();
           }
         }}
       />
       <button 
         onClick={handleSubmit}
         disabled={isSubmitting || !prompt.trim()}
         className="w-full bg-charcoal dark:bg-cream text-cream dark:text-charcoal font-mono text-xs tracking-widest uppercase py-2 hover:bg-accent dark:hover:bg-accent hover:text-cream transition-colors disabled:opacity-50 cursor-pointer"
       >
         {isSubmitting ? "Spawning..." : "Deploy Agent"}
       </button>
    </div>
  );
}

const nodeTypes = {
  agent: AgentNodeComponent,
  chat: ChatNodeComponent
};

// --- EVENTS ---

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

export function CanvasWorkspace() {
  const initialNodes = (() => {
    try {
      const saved = localStorage.getItem('swarm_canvas_nodes');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error("Failed to load canvas nodes", e);
    }
    return [
      {
        id: 'chat-node',
        type: 'chat',
        position: { x: 50, y: 50 },
        data: {}
      }
    ];
  })();

  const initialEdges = (() => {
    try {
      const saved = localStorage.getItem('swarm_canvas_edges');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error("Failed to load canvas edges", e);
    }
    return [];
  })();

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges);
  const [helpOpen, setHelpOpen] = useState(false);

  // Persist state
  useEffect(() => {
    localStorage.setItem('swarm_canvas_nodes', JSON.stringify(nodes));
  }, [nodes]);

  useEffect(() => {
    localStorage.setItem('swarm_canvas_edges', JSON.stringify(edges));
  }, [edges]);

  useEffect(() => {
    if (!isTauri()) return;

    let unlistenSpawn: (() => void) | undefined;
    let unlistenLog: (() => void) | undefined;
    let unlistenComplete: (() => void) | undefined;

    const setupListeners = async () => {
      unlistenSpawn = await listen<AgentEvent>("agent-spawned", (e) => {
        setNodes((nds) => {
          if (nds.find(n => n.id === e.payload.agent_id)) return nds;

          // Simple layout logic: 
          // If no parent, place at (100, 100 + rootCount * 250)
          // If parent, place at (parent.x + 400, parent.y + siblingCount * 200)
          let x = 100;
          let y = 100;

          if (e.payload.parent_id) {
             const parentNode = nds.find(n => n.id === e.payload.parent_id);
             if (parentNode) {
                const siblings = nds.filter(n => n.data?.parentId === e.payload.parent_id);
                x = parentNode.position.x + 400;
                y = parentNode.position.y + (siblings.length * 200);
             }
          } else {
             const roots = nds.filter(n => !n.data?.parentId);
             y = 100 + (roots.length * 250);
          }

          const newNode: Node = {
            id: e.payload.agent_id,
            type: 'agent',
            position: { x, y },
            data: { 
              prompt: e.payload.prompt, 
              status: 'running', 
              logs: ['Agent Spawned'],
              parentId: e.payload.parent_id
            },
          };

          return [...nds, newNode];
        });

        if (e.payload.parent_id) {
          setEdges((eds) => {
            const newEdge: Edge = {
              id: `e-${e.payload.parent_id}-${e.payload.agent_id}`,
              source: e.payload.parent_id!,
              target: e.payload.agent_id,
              animated: true,
              style: { stroke: '#A3B18A', strokeWidth: 2 } // Use accent color
            };
            return [...eds, newEdge];
          });
        }
      });

      unlistenLog = await listen<AgentLog>("agent-log", (e) => {
        setNodes((nds) => nds.map(node => {
          if (node.id === e.payload.agent_id) {
            return {
              ...node,
              data: {
                ...node.data,
                logs: [...(node.data.logs as string[]), e.payload.step],
                status: e.payload.status === "error" ? "error" : node.data.status
              }
            };
          }
          return node;
        }));
      });

      unlistenComplete = await listen<AgentEvent>("agent-complete", (e) => {
        setNodes((nds) => nds.map(node => {
          if (node.id === e.payload.agent_id) {
            return {
              ...node,
              data: {
                ...node.data,
                status: "completed",
                logs: [...(node.data.logs as string[]), "Done."],
              }
            };
          }
          return node;
        }));
        
        // Stop animation on edge when complete
        setEdges((eds) => eds.map(edge => {
            if (edge.target === e.payload.agent_id) {
                return { ...edge, animated: false, style: { stroke: '#6c757d', strokeWidth: 1 } };
            }
            return edge;
        }));
      });
    };

    setupListeners();

    return () => {
      if (unlistenSpawn) unlistenSpawn();
      if (unlistenLog) unlistenLog();
      if (unlistenComplete) unlistenComplete();
    };
  }, [setNodes, setEdges]);

  return (
    <div className="flex-1 h-screen w-full relative bg-cream dark:bg-charcoal-deep">
      {/* Header overlay */}
      <div className="absolute top-4 left-4 right-4 z-10 flex justify-between items-start pointer-events-none">
        <div className="bg-cream-dark dark:bg-charcoal-light border border-charcoal/10 dark:border-cream/10 p-4 pointer-events-auto shadow-lg flex items-center gap-4">
          <div>
            <h1 className="font-serif text-lg text-charcoal dark:text-cream flex items-center gap-3">
              Agent Swarm Canvas
              <button onClick={() => setHelpOpen(true)} className="w-5 h-5 flex items-center justify-center rounded-full border border-charcoal/20 dark:border-cream/20 hover:text-accent hover:border-accent transition-colors font-mono text-xs cursor-pointer" title="How to use the Canvas">?</button>
            </h1>
            <p className="font-mono text-[10px] uppercase tracking-wider text-charcoal/50 dark:text-cream/50 mt-1">
              Infinite Spatial Workspace
            </p>
          </div>
        </div>
      </div>

      <FeatureHelpModal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Agent Canvas Guide"
        description="The Canvas is a visual workspace that maps your indexed memories and displays active background agents operating in real-time."
        tips={[
          { icon: "⧉", title: "Memory Visualization", desc: "Local files and knowledge chunks are automatically mapped here. You can drag nodes around to organize them visually." },
          { icon: "[SYS]", title: "Background Agents", desc: "When you spawn an agent (e.g. '/bg Summarize my project'), it will appear on this canvas as a unique node, running autonomously." },
          { icon: "◎", title: "Interactive Hub", desc: "You can click on active agents to view their status or click on memories to jump to their source." }
        ]}
      />

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        fitView
        className="w-full h-full"
      >
        <Controls 
          className="!bg-cream dark:!bg-charcoal-mid !border-charcoal/10 dark:!border-cream/10 !shadow-xl overflow-hidden [&_button]:!bg-cream dark:[&_button]:!bg-charcoal-mid [&_button]:!border-b-charcoal/10 dark:[&_button]:!border-b-cream/10 [&_svg]:!fill-charcoal dark:[&_svg]:!fill-cream hover:[&_button]:!bg-charcoal/5 dark:hover:[&_button]:!bg-cream/5" 
        />
        <MiniMap className="!bg-cream dark:!bg-charcoal-mid !mask-none" maskColor="rgba(0, 0, 0, 0.1)" />
        <Background variant={BackgroundVariant.Dots} gap={24} size={2} color="#888888" style={{ opacity: 0.3 }} />
      </ReactFlow>
    </div>
  );
}
