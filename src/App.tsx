import { useState, useCallback, useEffect, useRef } from "react";
import { ChatStream, type ChatMessage } from "./components/ChatStream";
import { CommandInput } from "./components/CommandInput";
import { Sidebar, SettingsPanel, type ViewType } from "./components/Sidebar";
import { TerminalPrompt } from "./components/TerminalPrompt";
import { EmailPanel } from "./components/EmailPanel";
import { FileViewer } from "./components/FileViewer";
import { IntegrationsPanel } from "./components/IntegrationsPanel";
import { ConversationList } from "./components/ConversationList";
import { AgentPanel } from "./components/AgentPanel";
import { CalendarPanel } from "./components/CalendarPanel";
import { CanvasWorkspace } from "./components/CanvasWorkspace";
import { PersonaStudio } from "./components/PersonaStudio";
import { InfoPanel } from "./components/InfoPanel";
import { FeatureHelpModal } from "./components/FeatureHelpModal";
import { HardwareDetectModal } from "./components/HardwareDetectModal";
import { ThinkingVisualizer, type ProcessLog } from "./components/ThinkingVisualizer";
import type { Attachment } from "./components/AttachmentModal";
import {
  createConversation,
  listConversations,
  getConversationMessages,
  saveMessage,
  deleteConversation,
  getConversationCoreMemory,
  updateConversationCoreMemory,
  type Conversation,
} from "./services/conversations";
import { sendOllamaMessageStream, sendOllamaMessage, checkOllama, type ChatMsg } from "./services/ollama";
import { getPersona, formatPersonaPrompt } from "./services/persona";
import { searchMemory, formatRagContext, embedConversation, getProfileFacts, extractMemoryFromChat } from "./services/memory";
import { invoke } from "@tauri-apps/api/core";
import { buildSystemMessage } from "./services/system_prompt";

// ── Helpers ──────────────────────────────────────────────────────────

/** Generate a simple timestamp string. */
function timestamp(): string {
  const now = new Date();
  return now.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/** Generate a stable UUID. */
function uid(): string {
  return crypto.randomUUID();
}

// ── App ──────────────────────────────────────────────────────────────

/**
 * App — Root layout for Project Ledger.
 *
 * Horizontal flex: Sidebar (left rail) + Main area (flex column).
 * Main area: switchable content (Chat, Email, Files) based on sidebar selection.
 * Supports multi-conversation persistence via SQLite / in-memory fallback.
 * Integrates with Ollama for real AI inference.
 */
export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isDark, setIsDark] = useState(true);
  const [isDeepThink, setIsDeepThink] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeView, setActiveView] = useState<ViewType>("chat");
  const [selectedChatModel, setSelectedChatModel] = useState<string>("gemma2:2b");
  const [showHardwareDetect, setShowHardwareDetect] = useState(false);

  // Conversation state
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [conversationListOpen, setConversationListOpen] = useState(false);
  const [agentPanelOpen, setAgentPanelOpen] = useState(false);
  const [infoPanelOpen, setInfoPanelOpen] = useState(false);
  const [infoPanelTab, setInfoPanelTab] = useState<"faq" | "legal">("faq");
  const [chatHelpOpen, setChatHelpOpen] = useState(false);
  const [userName, setUserName] = useState("USER");

  // AI Generation state
  const [isThinking, setIsThinking] = useState(false);
  const streamCleanupRef = useRef<(() => void) | null>(null);

  // AI Inspector state
  const [processLogs, setProcessLogs] = useState<ProcessLog[]>([]);
  const [ragContextPreview, setRagContextPreview] = useState<string>("");

  // --- Radar Alert State ---
  const [radarAlert, setRadarAlert] = useState<string | null>(null);

  // Apply dark class to <html> element
  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);
  
  // Load theme and settings on mount
  useEffect(() => {
    const savedDark = localStorage.getItem("theme");
    if (savedDark !== null) {
      setIsDark(savedDark === "dark");
    }
    const savedDeepThink = localStorage.getItem("deepThink");
    if (savedDeepThink !== null) {
      setIsDeepThink(savedDeepThink === "true");
    }
    const savedModel = localStorage.getItem("chatModel");
    if (savedModel) setSelectedChatModel(savedModel);

    const hardwareDetected = localStorage.getItem("hardwareDetected");
    if (!hardwareDetected) {
      setShowHardwareDetect(true);
    }

    loadConversations();
    getPersona().then(p => setUserName(p.name?.toUpperCase() || "USER")).catch(console.error);
  }, []);

  // Listen for Radar Alerts from backend
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    import("@tauri-apps/api/event").then(({ listen }) => {
      listen<string>("radar-alert", (event) => {
        setRadarAlert(event.payload);
        // Auto-dismiss after 10 seconds
        setTimeout(() => setRadarAlert(null), 10000);
      }).then((un) => {
        unlisten = un;
      });
    }).catch(e => {
        if (e.message && e.message.includes("__TAURI_INTERNALS__")) {
            // expected in browser
        } else {
            console.error("Radar listen error:", e);
        }
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const loadConversations = useCallback(async () => {
    try {
      const convs = await listConversations();
      setConversations(convs);
    } catch (err) {
      console.error("Failed to load conversations:", err);
    }
  }, []);

  const toggleDark = useCallback(() => {
    setIsDark((prev) => !prev);
  }, []);

  const toggleDeepThink = useCallback(() => {
      setIsDeepThink((prev) => {
          const newVal = !prev;
          localStorage.setItem("deepThink", String(newVal));
          return newVal;
      });
  }, []);

  const toggleConversationList = useCallback(() => {
    setConversationListOpen((prev) => !prev);
  }, []);

  /** Select a conversation and load its messages. */
  const handleSelectConversation = useCallback(async (id: string) => {
    try {
      const msgs = await getConversationMessages(id);
      setMessages(
        msgs.map((m) => ({
          id: m.id,
          conversation_id: m.conversation_id,
          role: m.role as "user" | "assistant",
          content: m.content,
          timestamp: m.timestamp,
        })),
      );
      setActiveConversationId(id);
      setActiveView("chat");
    } catch (err) {
      console.error("Failed to load conversation messages:", err);
    }
  }, []);

  /** Start a new conversation (clears chat, first submit will persist). */
  const handleNewConversation = useCallback(() => {
    setMessages([]);
    setActiveConversationId(null);
  }, []);

  /** Delete a conversation. */
  const handleDeleteConversation = useCallback(
    async (id: string) => {
      try {
        await deleteConversation(id);
        setConversations((prev) => prev.filter((c) => c.id !== id));
        // If we deleted the active conversation, clear the chat
        if (activeConversationId === id) {
          setMessages([]);
          setActiveConversationId(null);
        }
      } catch (err) {
        console.error("Failed to delete conversation:", err);
      }
    },
    [activeConversationId],
  );

  /** Cancel an ongoing generation stream. */
  const handleCancelStream = useCallback(() => {
    if (streamCleanupRef.current) {
      streamCleanupRef.current(); // Unlisten from Tauri events
      streamCleanupRef.current = null;
    }
    setIsThinking(false);
  }, []);

  /** Handle user message submission. */
  const handleSubmit = useCallback(
    async (text: string, attachments: Attachment[] = []) => {
      const ts = timestamp();
      let convId = activeConversationId;

      // Auto-create a new conversation if none is active
      if (!convId) {
        convId = uid();
        const title = text.length > 50 ? text.substring(0, 50) + "…" : text || "New Conversation";
        try {
          await createConversation(convId, title);
          setActiveConversationId(convId);
          loadConversations();
        } catch (err) {
          console.error("Failed to create conversation:", err);
          return;
        }
      }

      // Check if it's a background agent task
      if (text.trim().startsWith("/bg ")) {
          const bgPrompt = text.trim().substring(4).trim();
          try {
              import("@tauri-apps/api/core").then(({ invoke }) => {
                  invoke("spawn_background_agent", { prompt: bgPrompt });
              });
              
              const systemMsg: ChatMessage = {
                  id: uid(),
                  conversation_id: convId,
                  role: "assistant",
                  content: `*(System: Spawned autonomous background agent for task: "${bgPrompt}")*`,
                  timestamp: ts,
              };
              
              setMessages((prev) => [...prev, systemMsg]);
              setIsThinking(false);
          } catch (e) {
              console.error("Failed to spawn bg agent:", e);
          }
          return;
      }

      let displayContent = text;
      if (attachments.length > 0) {
        displayContent += (text ? "\n\n" : "") + "*Attached context:* \n" + attachments.map(a => `- ${a.type === 'email' ? '[EMAIL]' : '[DOC]'} **${a.name}**`).join('\n');
      }

      const userMsg: ChatMessage = {
        id: uid(),
        conversation_id: convId,
        role: "user",
        content: displayContent,
        timestamp: ts,
      };

      const assistantMsgId = uid();
      const assistantConvId = convId; // capture for closure

      // 1. Update UI with user message only
      setMessages((prev) => [...prev, userMsg]);
      setIsThinking(true);
      setRagContextPreview("");
      setProcessLogs([
        { step: "User Input Received", status: "done" },
        { step: "Applying Persona Restrictions...", status: "active" }
      ]);

      // 2. Gather context for the AI
      let personaConfigPrompt = "";
      let coreMemoryStr = "";
      let ragContext = "";
      let activeViewContext = activeView !== "chat" ? `The user is currently looking at the '${activeView.toUpperCase()}' view in the application. Keep this context in mind if they ask vague questions like 'what is this' or 'summarize this'.` : "";
      let conversationHistory: ChatMsg[] = [];
      
      try {
        const persona = await getPersona();
        personaConfigPrompt = formatPersonaPrompt(persona);

        try {
          const profileFacts = await getProfileFacts();
          if (profileFacts.length > 0) {
            personaConfigPrompt += "\n\nCRITICAL FACTS TO REMEMBER ABOUT THE USER:\n";
            profileFacts.forEach((fact: string) => personaConfigPrompt += `- ${fact}\n`);
          }
          
          if (activeConversationId) {
             const coreMem = await getConversationCoreMemory(activeConversationId);
             if (coreMem && coreMem.trim().length > 0) {
                 coreMemoryStr = coreMem;
             }
          }
        } catch (e) {
          console.error("Failed to fetch profile facts or core memory:", e);
        }

        setProcessLogs(prev => [
          ...prev.slice(0, -1),
          { ...prev[prev.length - 1], status: "done" },
          { step: "Searching Semantic Memory...", status: "active" }
        ]);

        const searchResults = await searchMemory(text, 5);
        ragContext = formatRagContext(searchResults);
        setRagContextPreview(ragContext);
        
        const currentMsgs = messages.slice(-10);
        conversationHistory = currentMsgs.map(m => ({ role: m.role, content: m.content }));
      } catch (e) {
        console.error("Error gathering context:", e);
      }

      const finalSystemPrompt = buildSystemMessage(personaConfigPrompt, coreMemoryStr, ragContext, activeViewContext);

      // 3. Determine best model
      let modelName = selectedChatModel;
      setProcessLogs(prev => [
        ...prev.slice(0, -1),
        { ...prev[prev.length - 1], status: "done" },
        { step: "Connecting to Local LLM Engine...", status: "active", details: `Target Model: ${modelName}` }
      ]);

      try {
        const { getSystemMemory } = await import("./services/ollama");
        const status = await checkOllama();
        const memBytes = await getSystemMemory();
        
        // If they chose Ultra but don't actually have it (or RAM is too low), fallback
        if (modelName === "gemma3:12b") {
            const hasUltra = status.models.some(m => m.startsWith("gemma3"));
            if (!hasUltra || memBytes < 15.0 * 1024 * 1024 * 1024) {
               modelName = "llama3.2:3b";
               setProcessLogs(prev => [
                 ...prev.slice(0, -1),
                 { ...prev[prev.length - 1], details: `Target Model: ${modelName} (Fallback from gemma3 due to RAM)` }
               ]);
            }
        }
      } catch (e) {
        console.error("Failed to check models:", e);
      }

      // 4. Stream from Ollama or Run Reflection Engine
      let ollamaUserMessage = text;

      // Phase 1: Implicit View Context
      if (activeView !== "chat") {
        ollamaUserMessage = `[System Note: The user is currently looking at the '${activeView.toUpperCase()}' view in the application. Keep this context in mind if they ask vague questions like 'what is this' or 'summarize this'.]\n\n` + ollamaUserMessage;
      }

      if (attachments.length > 0) {
        ollamaUserMessage += "\n\n=== EXPLICIT ATTACHMENTS ===\n";
        for (const att of attachments) {
           const maxLen = 12000;
           const contentStr = att.content.length > maxLen ? att.content.substring(0, maxLen) + "\n...[TRUNCATED FOR CONTEXT WINDOW LIMIT]" : att.content;
           ollamaUserMessage += `\n--- Attached ${att.type.toUpperCase()}: ${att.name} ---\n${contentStr}\n`;
        }
      }

      let shouldDeepThink = isDeepThink;
      if (shouldDeepThink && selectedChatModel === "gemma2:2b") {
          shouldDeepThink = false;
          setProcessLogs(prev => [
            ...prev.slice(0, -1),
            { ...prev[prev.length - 1], status: "done" },
            { step: "Auto-bypassing Deep Think (Edge Model Selected)...", status: "done" }
          ]);
      } else if (shouldDeepThink) {
          // Heuristic: If the user explicitly asks for tool-heavy operations, bypass deep think
          const toolKeywords = ["search", "look up", "find", "email", "calendar", "schedule", "open"];
          const lowerText = text.toLowerCase();
          if (toolKeywords.some(kw => lowerText.includes(kw))) {
              shouldDeepThink = false;
              setProcessLogs(prev => [
                ...prev.slice(0, -1),
                { ...prev[prev.length - 1], status: "done" },
                { step: "Auto-bypassing Deep Think (Tool Intent Detected)...", status: "done" }
              ]);
          }
      }

      if (shouldDeepThink) {
          // ==========================================
          // PHASE 5: THE REFLECTION ENGINE (DEEP THINK)
          // ==========================================
          setProcessLogs(prev => [
            ...prev.slice(0, -1),
            { ...prev[prev.length - 1], status: "done" },
            { step: "Drafting Initial Response...", status: "active" }
          ]);

          try {
              const { sendOllamaMessage } = await import("./services/ollama");
              
              // We must pass string arrays for messages
              const chatMsgs = conversationHistory.map(m => ({ role: m.role, content: m.content }));
              
              // Step 4.1: Generate Draft
              const draftPrompt = `You are a brilliant assistant. Answer the user's prompt thoroughly. DO NOT attempt to use or output JSON tool calls. Provide a direct text response.\n\nPrompt: ${ollamaUserMessage}`;
              const draftResponse = await sendOllamaMessage(draftPrompt, chatMsgs, finalSystemPrompt, "", modelName);

              setProcessLogs(prev => [
                ...prev.slice(0, -1),
                { ...prev[prev.length - 1], status: "done" },
                { step: "Critiquing Logic and Accuracy...", status: "active" }
              ]);

              // Step 4.2: Generate Critique
              const critiquePrompt = `You are an expert critic. Review this drafted response to the user's prompt. Identify any logical flaws, hallucinations, bad formatting, or deviations from the user's persona/instructions. Be concise.\n\nUser Prompt: ${ollamaUserMessage}\n\nDraft Response: ${draftResponse}\n\nCritique:`;
              const critiqueResponse = await sendOllamaMessage(critiquePrompt, [], "", "", "llama3.2:3b"); // use fast model for critique

              setProcessLogs(prev => [
                ...prev.slice(0, -1),
                { ...prev[prev.length - 1], status: "done" },
                { step: "Revising Final Response...", status: "active" }
              ]);

              // Step 4.3: Final Streamed Revision
              const revisionPrompt = `The user asked the following question:\n"${ollamaUserMessage}"\n\nYou previously drafted this response:\n"${draftResponse}"\n\nHowever, a critic provided the following feedback:\n"${critiqueResponse}"\n\nYour task is to completely rewrite your response to perfectly satisfy the user's prompt while addressing all of the critic's feedback. Apply your persona and tone strictly. Output ONLY the final revised response. No conversational filler.`;
              
              const revisionMsgs = [...chatMsgs];

              const cleanup = await sendOllamaMessageStream(
                revisionPrompt,
                revisionMsgs,
                finalSystemPrompt,
                "", // ragContext empty to save context window
                modelName,
                true, // disable tools during Deep Think revision
                (chunk: string) => {
                  setIsThinking(false);
                  setMessages((prev) => {
                    const exists = prev.find(m => m.id === assistantMsgId);
                    if (exists) {
                      return prev.map((msg) =>
                        msg.id === assistantMsgId
                          ? { ...msg, content: msg.content + chunk }
                          : msg,
                      );
                    } else {
                      return [
                        ...prev,
                        {
                          id: assistantMsgId,
                          conversation_id: assistantConvId,
                          role: "assistant" as const,
                          content: chunk,
                          timestamp: "",
                        }
                      ];
                    }
                  });
                },
                async (fullResponse: string) => {
                  streamCleanupRef.current = null;
                  const finalTs = timestamp();
                  setIsThinking(false);
                  
                  setProcessLogs(prev => [
                    ...prev.slice(0, -1),
                    { ...prev[prev.length - 1], status: "done" },
                    { step: "Processing complete", status: "done" }
                  ]);
        
                  setMessages((prev) => {
                    const exists = prev.find(m => m.id === assistantMsgId);
                    if (exists) {
                      return prev.map((msg) =>
                        msg.id === assistantMsgId
                          ? { ...msg, content: fullResponse, timestamp: finalTs }
                          : msg,
                      );
                    } else {
                      return [
                        ...prev,
                        {
                          id: assistantMsgId,
                          conversation_id: assistantConvId,
                          role: "assistant" as const,
                          content: fullResponse.trim().length === 0 ? "*(The local model returned an empty response. This usually happens when an Edge-tier model is overwhelmed by complex instructions or Deep Think pipelines. Try disabling Deep Think or switching to a higher Tier.)*" : fullResponse,
                          timestamp: finalTs,
                        }
                      ];
                    }
                  });
        
                  try {
                    await saveMessage({ id: userMsg.id, conversation_id: assistantConvId, role: userMsg.role, content: userMsg.content, timestamp: userMsg.timestamp });
                    await saveMessage({ id: assistantMsgId, conversation_id: assistantConvId, role: "assistant", content: fullResponse, timestamp: finalTs });
                    
                    const fullHistory = [...conversationHistory, { role: "assistant", content: fullResponse }];
                    if (fullHistory.length % 4 === 0) { extractMemoryFromChat(fullHistory).catch(console.error); }
                  } catch (err) { console.error("Failed to persist messages:", err); }
                  loadConversations();
                }
              );
              streamCleanupRef.current = cleanup;

          } catch (e) {
              console.error("Deep Think Failed:", e);
              setIsThinking(false);
          }
          return;
      }

      // ==========================================
      // STANDARD STREAM (NO DEEP THINK)
      // ==========================================
      setProcessLogs(prev => [
        ...prev.slice(0, -1),
        { ...prev[prev.length - 1], status: "done" },
        { step: "Generating Response...", status: "active" }
      ]);
      
      const cleanup = await sendOllamaMessageStream(
        ollamaUserMessage,
        conversationHistory,
        finalSystemPrompt,
        "", // ragContext is now pre-baked into the final system prompt!
        modelName,
        modelName === "gemma2:2b", // disable tools for Tier 1 edge model to prevent hallucinated tool loops
        // onChunk: append token to the in-progress assistant message
        (chunk: string) => {
          setIsThinking(false);
          setMessages((prev) => {
            const exists = prev.find(m => m.id === assistantMsgId);
            if (exists) {
              return prev.map((msg) =>
                msg.id === assistantMsgId
                  ? { ...msg, content: msg.content + chunk }
                  : msg,
              );
            } else {
              return [
                ...prev,
                {
                  id: assistantMsgId,
                  conversation_id: assistantConvId,
                  role: "assistant" as const,
                  content: chunk,
                  timestamp: "",
                }
              ];
            }
          });
        },
        // onDone: finalize the message and persist
        async (fullResponse: string) => {
          streamCleanupRef.current = null;
          const finalTs = timestamp();
          setIsThinking(false);
          
          setProcessLogs(prev => [
            ...prev.slice(0, -1),
            { ...prev[prev.length - 1], status: "done" },
            { step: "Processing complete", status: "done" }
          ]);

          // Update the assistant message with final content and timestamp
          setMessages((prev) => {
            const exists = prev.find(m => m.id === assistantMsgId);
            if (exists) {
              return prev.map((msg) =>
                msg.id === assistantMsgId
                  ? { ...msg, content: fullResponse, timestamp: finalTs }
                  : msg,
              );
            } else {
              return [
                ...prev,
                {
                  id: assistantMsgId,
                  conversation_id: assistantConvId,
                  role: "assistant" as const,
                  content: fullResponse.trim().length === 0 ? "*(The local model returned an empty response. This usually happens when an Edge-tier model is overwhelmed by complex instructions. Try a less restrictive prompt or switch to a higher Tier.)*" : fullResponse,
                  timestamp: finalTs,
                }
              ];
            }
          });

          // Persist both messages
          try {
            await saveMessage({
              id: userMsg.id,
              conversation_id: assistantConvId,
              role: userMsg.role,
              content: userMsg.content,
              timestamp: userMsg.timestamp,
            });
            await saveMessage({
              id: assistantMsgId,
              conversation_id: assistantConvId,
              role: "assistant",
              content: fullResponse,
              timestamp: finalTs,
            });

            // Background embed
            embedConversation(assistantConvId).catch(e =>
              console.error("Background embed failed:", e),
            );
            
            // Trigger background memory extraction periodically (e.g. every 4 messages)
            const fullHistory = [...conversationHistory, { role: "assistant", content: fullResponse } as ChatMsg];
            if (fullHistory.length % 4 === 0) {
              extractMemoryFromChat(fullHistory).catch(console.error);
            }
            
            // Phase 4: Auto-tag conversations periodically
            if (fullHistory.length % 3 === 0) {
              invoke("auto_tag_content", {
                  sourceId: assistantConvId,
                  sourceType: "conversation",
                  content: `User: ${userMsg.content}\n\nAssistant: ${fullResponse}`
              }).catch(err => console.error("Auto-tag failed:", err));
            }

            // Phase 3: Background auto-summarization of old messages for Core Memory
            if (fullHistory.length >= 10 && fullHistory.length % 5 === 0) {
               const historyText = fullHistory.slice(0, fullHistory.length - 2).map(m => `${m.role.toUpperCase()}: ${m.content}`).join("\n\n");
               getConversationCoreMemory(assistantConvId).then(existingMem => {
                   const summarizePrompt = `Please summarize the following conversation history into a dense, concise paragraph. Focus ONLY on retaining critical facts, user preferences, names, and decisions made. Ignore pleasantries.\n\nExisting Core Memory:\n${existingMem}\n\nRecent History:\n${historyText}\n\nOutput ONLY the new concatenated core memory paragraph.`;
                   
                   sendOllamaMessage(summarizePrompt, [], "You are a background summarization agent. Output only raw summary. No markdown. No conversational filler.", "", "llama3.2:3b")
                     .then(summary => {
                         updateConversationCoreMemory(assistantConvId, summary.trim());
                     })
                     .catch(err => console.error("Auto-summarize failed:", err));
               });
            }

          } catch (err) {
            console.error("Failed to persist messages:", err);
          }

          loadConversations();
        },
      );
      
      streamCleanupRef.current = cleanup;
    },
    [activeConversationId, loadConversations, messages, selectedChatModel, isDeepThink],
  );

  return (
    <div className="flex h-screen bg-cream dark:bg-charcoal-deep text-charcoal dark:text-cream transition-colors duration-300">
      <TerminalPrompt />
      {/* Sidebar */}
      <Sidebar
        isDark={isDark}
        onToggleDark={toggleDark}
        isDeepThink={isDeepThink}
        onToggleDeepThink={toggleDeepThink}
        onOpenSettings={() => setSettingsOpen(true)}
        activeView={activeView}
        onChangeView={setActiveView}
        onToggleConversationList={toggleConversationList}
        onOpenAgents={() => setAgentPanelOpen(true)}
        onOpenInfoPanel={(tab) => {
          setInfoPanelTab(tab);
          setInfoPanelOpen(true);
        }}
        selectedChatModel={selectedChatModel}
        onChangeChatModel={setSelectedChatModel}
      />

      {/* Settings panel (slides over) */}
      <SettingsPanel
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        isDark={isDark}
        onToggleDark={toggleDark}
        isDeepThink={isDeepThink}
        onToggleDeepThink={toggleDeepThink}
        selectedChatModel={selectedChatModel}
        onChangeChatModel={setSelectedChatModel}
      />

      {/* Conversation list panel (slides over) */}
      <ConversationList
        isOpen={conversationListOpen}
        onClose={() => setConversationListOpen(false)}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onNewConversation={handleNewConversation}
        onDeleteConversation={handleDeleteConversation}
      />

      {/* Agent panel (slides over) */}
      <AgentPanel
        isOpen={agentPanelOpen}
        onClose={() => setAgentPanelOpen(false)}
        onOpenConversation={handleSelectConversation}
      />

      {/* Info panel (slides over) */}
      <InfoPanel
        isOpen={infoPanelOpen}
        onClose={() => setInfoPanelOpen(false)}
        defaultTab={infoPanelTab}
      />

      {/* Main content area — switches based on activeView */}
      <main className="flex flex-col flex-1 min-w-0 relative">
        {radarAlert && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 animate-[slide-down_0.3s_ease-out] w-full max-w-lg">
            <div className="bg-charcoal dark:bg-cream text-cream dark:text-charcoal border-l-4 border-accent px-6 py-4 shadow-2xl flex items-center gap-4">
              <span className="text-xl">OLLAMA</span>
              <div className="flex-1">
                <h4 className="font-serif font-bold text-sm mb-1 text-accent dark:text-charcoal-deep">Radar Intelligence Alert</h4>
                <p className="font-mono text-[10px] opacity-90 leading-tight tracking-wider">{radarAlert}</p>
              </div>
              <button 
                onClick={() => setRadarAlert(null)}
                className="opacity-50 hover:opacity-100 transition-opacity font-mono text-xl"
              >
                &times;
              </button>
            </div>
          </div>
        )}

        {activeView === "chat" && (
          <div className="flex flex-1 overflow-hidden relative">
            <div className="absolute top-4 right-4 z-50 pointer-events-auto flex items-center gap-3">
              <button onClick={() => setChatHelpOpen(true)} className="w-6 h-6 flex items-center justify-center rounded-full bg-cream dark:bg-charcoal border border-charcoal/30 dark:border-cream/30 hover:text-accent hover:border-accent transition-colors font-mono text-sm cursor-pointer shadow-md text-charcoal dark:text-cream" title="Chat Commands Guide">?</button>
            </div>
            <div className="flex-1 flex flex-col min-w-0 border-r border-charcoal/10 dark:border-cream/10 relative">
              <ChatStream 
                messages={messages} 
                isThinking={isThinking} 
                userName={userName} 
                onContinueTools={() => handleSubmit("Yes, please continue executing tools and finish your thought.")}
              />
              <CommandInput 
                onSubmit={handleSubmit} 
                onCancel={handleCancelStream} 
                disabled={isThinking} 
                selectedChatModel={selectedChatModel}
                onChangeChatModel={setSelectedChatModel}
              />
            </div>
            <ThinkingVisualizer logs={processLogs} ragContext={ragContextPreview} />
            <FeatureHelpModal
              isOpen={chatHelpOpen}
              onClose={() => setChatHelpOpen(false)}
              title="Chat & Command Guide"
              description="The Chat view is your primary interface for interacting with the local AI model. You can type normally, or use powerful slash commands."
              tips={[
                { icon: "[EDIT]", title: "Direct Chat", desc: "Just type your question. The AI will automatically search your local files, emails, or the web if it needs more context." },
                { icon: "/", title: "Slash Commands", desc: "Type '/bg <task>' to spawn a background Swarm Agent. Use the paperclip icon to force attach specific files to your prompt." },
                { icon: "[SEARCH]", title: "AI Inspector", desc: "The panel on the right shows exactly what the AI is thinking, including the tools it runs and the local context it retrieved." }
              ]}
            />
          </div>
        )}

        {activeView === "email" && <EmailPanel />}

        {activeView === "files" && <FileViewer />}

        {activeView === "integrations" && <IntegrationsPanel />}
        {activeView === "calendar" && <CalendarPanel />}
        {activeView === "canvas" && <CanvasWorkspace />}
        {activeView === "persona" && (
          <div className="flex-1 overflow-hidden">
            <PersonaStudio />
          </div>
        )}
      </main>

      {showHardwareDetect && (
        <HardwareDetectModal 
          onComplete={(model) => {
            setSelectedChatModel(model);
            localStorage.setItem("chatModel", model);
            localStorage.setItem("hardwareDetected", "true");
            setShowHardwareDetect(false);
          }}
          onDismiss={() => {
            localStorage.setItem("hardwareDetected", "true");
            setShowHardwareDetect(false);
          }}
        />
      )}
    </div>
  );
}
