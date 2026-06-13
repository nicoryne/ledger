/**
 * credentials.ts — TypeScript service for secure credential storage.
 *
 * Wraps Tauri invoke commands for IMAP/SMTP credential management.
 * Falls back gracefully when running in browser dev mode (no Tauri).
 */

// ── Types ────────────────────────────────────────────────────────────

export interface EmailCredentials {
  email: string;
  imap_host: string;
  imap_port: number;
  smtp_host: string;
  smtp_port: number;
  username: string;
  password: string;
}

export interface CredentialStatus {
  configured: boolean;
  email: string | null;
  imap_host: string | null;
  smtp_host: string | null;
}

// ── Tauri detection ──────────────────────────────────────────────────

function isTauri(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    throw new Error(`Tauri not available. Cannot invoke "${cmd}" in browser mode.`);
  }
  // Dynamic import to avoid build errors when Tauri is not present
  const { invoke: tauriInvoke } = await import("@tauri-apps/api/core");
  return tauriInvoke<T>(cmd, args);
}

// ── API ──────────────────────────────────────────────────────────────

/** Save email credentials to the encrypted local store. */
export async function saveCredentials(credentials: EmailCredentials): Promise<void> {
  return invoke("save_credentials", { credentials });
}

/** Get stored credentials (includes password — use sparingly). */
export async function getCredentials(): Promise<EmailCredentials | null> {
  return invoke("get_credentials");
}

/** Get credential status (safe — never includes password). */
export async function getCredentialStatus(): Promise<CredentialStatus> {
  if (!isTauri()) {
    return { configured: false, email: null, imap_host: null, smtp_host: null };
  }
  return invoke("get_credential_status");
}

/** Delete stored credentials. */
export async function deleteCredentials(): Promise<void> {
  return invoke("delete_credentials");
}

/** Check if running inside Tauri (vs browser dev mode). */
export { isTauri };
