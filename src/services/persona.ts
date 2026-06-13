/**
 * persona.ts — Frontend service for managing the user persona configuration.
 */

// ── Types ────────────────────────────────────────────────────────────

export interface Persona {
  name: string;
  tone: string;
  rules: string[];
  context: string;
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

let memPersona: Persona = {
  name: "User",
  tone: "Professional and clear",
  rules: [
    "Be concise and direct",
    "Use structured formatting when appropriate",
  ],
  context: "Simulated browser environment user.",
};

// ── API ──────────────────────────────────────────────────────────────

/** Get the current persona configuration. */
export async function getPersona(): Promise<Persona> {
  if (!isTauri()) {
    return { ...memPersona, rules: [...memPersona.rules] };
  }
  return invoke("get_persona");
}

/** Update the persona configuration. */
export async function updatePersona(persona: Persona): Promise<void> {
  if (!isTauri()) {
    memPersona = { ...persona, rules: [...persona.rules] };
    return;
  }
  return invoke("update_persona", { persona });
}

/** Format the persona into a system prompt string (mimics the Rust to_prompt behavior). */
export function formatPersonaPrompt(persona: Persona): string {
  const parts: string[] = [];
  
  parts.push("[CRITICAL SYSTEM INSTRUCTION]");
  parts.push("You must STRICTLY adhere to the following persona rules at all times. Do not break character. Do not provide a generic AI response. Prioritize these rules above all other assistant behaviors:");
  parts.push("===========================");

  if (persona.name) {
    parts.push(`The user's name is ${persona.name}.`);
  }
  if (persona.tone) {
    parts.push(`Communication tone: ${persona.tone}.`);
  }
  if (persona.context) {
    parts.push(`Background: ${persona.context}`);
  }
  if (persona.rules && persona.rules.length > 0) {
    parts.push("Communication rules:");
    persona.rules.forEach((rule) => {
      parts.push(`- ${rule}`);
    });
  }
  
  parts.push("===========================");
  parts.push("[END SYSTEM INSTRUCTION]");
  
  return parts.join("\n");
}
