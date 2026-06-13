/**
 * conversations.ts — TypeScript service for conversation persistence.
 *
 * Wraps Tauri invoke commands for conversation & message management.
 * Falls back to in-memory storage when running in browser dev mode.
 */

// ── Types ────────────────────────────────────────────────────────────

export interface Conversation {
  id: string;
  title: string;
  core_memory: string;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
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

// ── In-memory fallback for browser dev mode ──────────────────────────

const memConversations = new Map<string, Conversation>();
const memMessages = new Map<string, Message[]>();

function nowISO(): string {
  return new Date().toISOString().replace("T", " ").substring(0, 19);
}

// ── API ──────────────────────────────────────────────────────────────

/** Create a new conversation. */
export async function createConversation(id: string, title: string): Promise<void> {
  if (!isTauri()) {
    const now = nowISO();
    memConversations.set(id, {
      id,
      title,
      core_memory: "",
      created_at: now,
      updated_at: now,
      message_count: 0,
    });
    memMessages.set(id, []);
    return;
  }
  return invoke("create_conversation", { id, title });
}

/** List conversations with message counts, sorted by most recent. */
export async function listConversations(
  limit = 100,
  offset = 0,
): Promise<Conversation[]> {
  if (!isTauri()) {
    const all = Array.from(memConversations.values())
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return all.slice(offset, offset + limit);
  }
  return invoke("list_conversations", { limit, offset });
}

/** Get all messages for a conversation. */
export async function getConversationMessages(
  conversationId: string,
): Promise<Message[]> {
  if (!isTauri()) {
    return memMessages.get(conversationId) ?? [];
  }
  return invoke("get_conversation_messages", { conversationId });
}

/** Save a single message to a conversation. */
export async function saveMessage(msg: Message): Promise<void> {
  if (!isTauri()) {
    const msgs = memMessages.get(msg.conversation_id) ?? [];
    msgs.push(msg);
    memMessages.set(msg.conversation_id, msgs);
    // Update conversation timestamp and message count
    const conv = memConversations.get(msg.conversation_id);
    if (conv) {
      conv.updated_at = nowISO();
      conv.message_count = msgs.length;
    }
    return;
  }
  return invoke("save_message", {
    id: msg.id,
    conversationId: msg.conversation_id,
    role: msg.role,
    content: msg.content,
    timestamp: msg.timestamp,
  });
}

/** Rename a conversation. */
export async function renameConversation(
  id: string,
  title: string,
): Promise<void> {
  if (!isTauri()) {
    const conv = memConversations.get(id);
    if (conv) {
      conv.title = title;
      conv.updated_at = nowISO();
    }
    return;
  }
  return invoke("rename_conversation", { id, title });
}

/** Delete a conversation and all its messages. */
export async function deleteConversation(id: string): Promise<void> {
  if (!isTauri()) {
    memConversations.delete(id);
    memMessages.delete(id);
    return;
  }
  return invoke("delete_conversation", { id });
}

/** Get total conversation count. */
export async function getConversationCount(): Promise<number> {
  if (!isTauri()) {
    return memConversations.size;
  }
  return invoke("get_conversation_count");
}

export async function getConversationCoreMemory(id: string): Promise<string> {
  if (!isTauri()) {
    return memConversations.get(id)?.core_memory ?? "";
  }
  return invoke("get_conversation_core_memory", { id });
}

export async function updateConversationCoreMemory(id: string, memory: string): Promise<void> {
  if (!isTauri()) {
    const conv = memConversations.get(id);
    if (conv) {
      conv.core_memory = memory;
    }
    return;
  }
  return invoke("update_conversation_core_memory", { id, memory });
}
