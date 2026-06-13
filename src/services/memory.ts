/**
 * memory.ts — Frontend service for interacting with the LanceDB vector store
 * through the Tauri backend.
 */

// ── Types ────────────────────────────────────────────────────────────

export interface MemorySearchResult {
  id: string;
  source_type: string;
  content: string;
  score: number;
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

/**
 * Embed all messages from a conversation into the vector store.
 * Returns the number of messages embedded.
 */
export async function embedConversation(conversationId: string): Promise<number> {
  if (!isTauri()) {
    console.log(`[Browser Simulation] Embedding conversation ${conversationId}`);
    return 0;
  }
  return invoke("embed_conversation", { conversationId });
}

/**
 * Search the vector store for relevant context given a text query.
 */
export async function searchMemory(query: string, limit: number = 5): Promise<MemorySearchResult[]> {
  if (!isTauri()) {
    console.log(`[Browser Simulation] Searching memory for: ${query}`);
    return [];
  }
  return invoke("search_memory", { query, limit });
}

/**
 * Embed a document string directly into the vector store.
 */
export async function embedDocument(
  sourceId: string,
  sourceType: string,
  content: string
): Promise<number> {
  if (!isTauri()) {
    console.log(`[Browser Simulation] Embedding document ${sourceId} (${sourceType})`);
    return 1;
  }
  return invoke("embed_document", { sourceId, sourceType, content });
}

/**
 * Format search results into a context string for the LLM prompt.
 */
export function formatRagContext(results: MemorySearchResult[]): string {
  if (!results || results.length === 0) return "";
  
  const parts = results.map(r => `[Source: ${r.source_type}] ${r.content}`);
  return parts.join("\n\n---\n\n");
}

/**
 * Retrieve all extracted user profile facts.
 */
export async function getProfileFacts(): Promise<string[]> {
  if (!isTauri()) return [];
  return invoke("get_profile_facts");
}

/**
 * Trigger background memory extraction from chat transcript.
 */
export async function extractMemoryFromChat(conversationHistory: any[]): Promise<void> {
  if (!isTauri()) return;
  return invoke("extract_memory_from_chat", { conversationHistory });
}
