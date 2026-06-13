/**
 * email.ts — TypeScript service for offline email management.
 *
 * Wraps Tauri invoke commands for email polling, listing, and search.
 */

// ── Types ────────────────────────────────────────────────────────────

export interface EmailSummary {
  id: number;
  message_id: string;
  from_addr: string;
  subject: string;
  date: string;
  folder: string;
  is_read: boolean;
  is_starred: boolean;
  snippet: string;
}

export interface EmailAttachment {
  id: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  local_path: string | null;
}

export interface EmailRecord {
  id: number;
  message_id: string;
  from_addr: string;
  to_addr: string;
  subject: string;
  body_text: string;
  body_html: string | null;
  date: string;
  folder: string;
  is_read: boolean;
  is_starred: boolean;
  created_at: string;
  attachments: EmailAttachment[];
}

export interface PollResult {
  new_emails: number;
  total_fetched: number;
  errors: string[];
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

/** Poll IMAP server for new emails and store in local SQLite. */
export async function pollEmails(folder: string = "INBOX"): Promise<PollResult> {
  return invoke("poll_emails", { folder });
}

/** Get email summaries from local database. */
export async function getEmails(
  folder = "INBOX",
  limit = 50,
  offset = 0,
): Promise<EmailSummary[]> {
  if (!isTauri()) return [];
  return invoke("get_emails", { folder, limit, offset });
}

/** Get full email details by ID. */
export async function getEmailById(id: number): Promise<EmailRecord | null> {
  return invoke("get_email_by_id", { id });
}

/** Search emails by text query. */
export async function searchEmails(
  query: string,
  limit = 20,
): Promise<EmailSummary[]> {
  if (!isTauri()) return [];
  return invoke("search_emails", { query, limit });
}

/**
 * Get email count for a folder.
 */
export async function getEmailCount(folder: string): Promise<number> {
  if (!isTauri()) return 0;
  return invoke("get_email_count", { folder });
}

/**
 * Send an email via OAuth (Gmail API).
 */
export async function sendEmail(to: string, subject: string, body: string): Promise<void> {
  if (!isTauri()) {
    console.log(`[Browser Simulation] Sending email to ${to}`);
    return;
  }
  return invoke("send_email", { to, subject, body });
}
