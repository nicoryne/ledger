/**
 * ollama.ts — Frontend service for communicating with the local Ollama instance
 * through the Tauri backend.
 */

// ── Types ────────────────────────────────────────────────────────────

export interface OllamaStatus {
  running: boolean;
  models: string[];
}

export interface ChatMsg {
  role: "system" | "user" | "assistant";
  content: string;
}

// ── Tauri detection ──────────────────────────────────────────────────

function isTauri(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new Error(`Tauri not available. Cannot invoke "${cmd}" in browser mode.`);
  }
  const { invoke: tauriInvoke } = await import("@tauri-apps/api/core");
  return tauriInvoke<T>(cmd, args);
}

// ── API ──────────────────────────────────────────────────────────────

/** Check Ollama status and available models. */
export async function checkOllama(): Promise<OllamaStatus> {
  if (!isTauri()) {
    return {
      running: true,
      models: ["nomic-embed-text", "llama3.2:3b", "gemma2:2b", "gemma3:12b"],
    };
  }
  return invoke("check_ollama");
}

/** Get total system memory in bytes */
export async function getSystemMemory(): Promise<number> {
  if (!isTauri()) return 16 * 1024 * 1024 * 1024; // Default 16GB for browser testing
  return invoke("get_system_memory");
}

/** 
 * Send a message (non-streaming). RAG context and persona injection
 * are handled by the Rust backend.
 */
export async function sendOllamaMessage(
  userMessage: string,
  conversationHistory: ChatMsg[],
  personaPrompt: string,
  ragContext: string,
  modelName: string,
): Promise<string> {
  if (!isTauri()) {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve("This is a simulated browser response. The real Ollama pipeline requires the Tauri app to be running.");
      }, 1500);
    });
  }
  
  return invoke("ollama_chat", {
    userMessage,
    conversationHistory,
    personaPrompt,
    ragContext,
    modelName,
  });
}

/**
 * Send a message with token-by-token streaming.
 * 
 * @param onChunk — called with each new token as it arrives
 * @param onDone — called with the full response when streaming completes
 * @returns a cleanup function to unlisten from events
 */
export async function sendOllamaMessageStream(
  userMessage: string,
  conversationHistory: ChatMsg[],
  personaPrompt: string,
  ragContext: string,
  modelName: string,
  disableTools: boolean,
  onChunk: (chunk: string) => void,
  onDone: (fullResponse: string) => void,
): Promise<() => void> {
  if (!isTauri()) {
    // Browser simulation: fake streaming by splitting a sentence into words
    const fakeResponse = "This is a simulated streaming response from the browser development environment. The real Ollama pipeline requires the Tauri desktop app.";
    const words = fakeResponse.split(" ");
    let i = 0;
    const interval = setInterval(() => {
      if (i < words.length) {
        const chunk = (i === 0 ? "" : " ") + words[i];
        onChunk(chunk);
        i++;
      } else {
        clearInterval(interval);
        onDone(fakeResponse);
      }
    }, 80);
    return () => clearInterval(interval);
  }

  const { listen } = await import("@tauri-apps/api/event");

  // Set up event listeners BEFORE invoking the command
  const unlistenChunk = await listen<string>("ollama-stream-chunk", (event) => {
    onChunk(event.payload);
  });

  const unlistenDone = await listen<string>("ollama-stream-done", (event) => {
    onDone(event.payload);
    // Clean up listeners after done
    unlistenChunk();
    unlistenDone();
  });

  // Fire the streaming command (don't await the full result — events handle it)
  invoke("ollama_chat_stream", {
    userMessage,
    conversationHistory,
    personaPrompt,
    ragContext,
    modelName,
    disableTools,
  }).catch((err) => {
    console.error("Stream command error:", err);
    onDone(`Error: ${err}`);
    unlistenChunk();
    unlistenDone();
  });

  // Return cleanup function
  return () => {
    unlistenChunk();
    unlistenDone();
  };
}

export interface PullProgressEvent {
  status: string;
  digest?: string;
  total?: number;
  completed?: number;
}

/**
 * Pull a model from the Ollama registry.
 */
export async function pullOllamaModel(
  modelName: string,
  onProgress: (progress: PullProgressEvent) => void,
  onDone: (error?: string) => void,
): Promise<() => void> {
  if (!isTauri()) {
    onDone("Tauri not available");
    return () => {};
  }

  const { listen } = await import("@tauri-apps/api/event");

  const unlistenProgress = await listen<PullProgressEvent>("ollama-pull-progress", (event) => {
    onProgress(event.payload);
  });

  const unlistenDone = await listen<string>("ollama-pull-done", () => {
    onDone();
    unlistenProgress();
    unlistenDone();
    unlistenError();
  });

  const unlistenError = await listen<string>("ollama-pull-error", (event) => {
    onDone(event.payload);
    unlistenProgress();
    unlistenDone();
    unlistenError();
  });

  invoke("ollama_pull_model", { modelName }).catch((err) => {
    console.error("Pull command error:", err);
    onDone(`Error: ${err}`);
    unlistenProgress();
    unlistenDone();
    unlistenError();
  });

  return () => {
    unlistenProgress();
    unlistenDone();
    unlistenError();
  };
}

