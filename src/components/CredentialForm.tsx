import { useState, useCallback, useEffect } from "react";
import {
  saveCredentials,
  getCredentials,
  deleteCredentials,
  isTauri,
  type EmailCredentials,
} from "../services/credentials";

interface CredentialFormProps {
  onStatusChange?: (configured: boolean) => void;
}

/**
 * CredentialForm — Editorial-styled form for IMAP/SMTP credential entry.
 *
 * Rendered inside the Settings panel. Shows either a setup form
 * or a connected status with the option to disconnect.
 */
export function CredentialForm({ onStatusChange }: CredentialFormProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [existingEmail, setExistingEmail] = useState<string | null>(null);

  // Form state
  const [form, setForm] = useState<EmailCredentials>({
    email: "",
    imap_host: "",
    imap_port: 993,
    smtp_host: "",
    smtp_port: 587,
    username: "",
    password: "",
  });

  // Load existing credentials on mount
  useEffect(() => {
    if (!isTauri()) return;
    getCredentials()
      .then((creds) => {
        if (creds) {
          setExistingEmail(creds.email);
          setForm(creds);
          onStatusChange?.(true);
        }
      })
      .catch(() => {
        // No credentials stored yet
      });
  }, []);

  const handleSave = useCallback(async () => {
    setError(null);
    setSuccess(false);
    setIsSaving(true);

    try {
      if (!form.email || !form.imap_host || !form.username || !form.password) {
        throw new Error("Required fields are missing.");
      }
      await saveCredentials(form);
      setExistingEmail(form.email);
      setIsEditing(false);
      setSuccess(true);
      onStatusChange?.(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsSaving(false);
    }
  }, [form, onStatusChange]);

  const handleDelete = useCallback(async () => {
    try {
      await deleteCredentials();
      setExistingEmail(null);
      setForm({
        email: "",
        imap_host: "",
        imap_port: 993,
        smtp_host: "",
        smtp_port: 587,
        username: "",
        password: "",
      });
      setIsEditing(false);
      onStatusChange?.(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [onStatusChange]);

  const updateField = useCallback(
    (field: keyof EmailCredentials, value: string | number) => {
      setForm((prev) => ({ ...prev, [field]: value }));
    },
    [],
  );

  // Browser mode notice
  if (!isTauri()) {
    return (
      <div className="border border-charcoal/10 dark:border-cream/10 px-4 py-3">
        <p className="font-mono text-[10px] text-charcoal/40 dark:text-cream/40 tracking-wider">
          Email credentials require the Tauri desktop app.
          <br />
          Run with <span className="text-accent">cargo tauri dev</span> to enable.
        </p>
      </div>
    );
  }

  // Connected state
  if (existingEmail && !isEditing) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <span className="inline-block w-2 h-2 bg-accent flex-shrink-0" />
          <span className="font-mono text-xs text-charcoal/70 dark:text-cream/70">
            {existingEmail}
          </span>
        </div>

        {success && (
          <p className="font-mono text-[10px] text-accent tracking-wider">
            CREDENTIALS SAVED SUCCESSFULLY
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="font-mono text-[10px] tracking-wider uppercase text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream transition-colors cursor-pointer border border-charcoal/10 dark:border-cream/10 px-3 py-1.5"
          >
            EDIT
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="font-mono text-[10px] tracking-wider uppercase text-charcoal/30 dark:text-cream/30 hover:text-red-600 transition-colors cursor-pointer border border-charcoal/10 dark:border-cream/10 px-3 py-1.5"
          >
            DISCONNECT
          </button>
        </div>
      </div>
    );
  }

  // Edit / Setup form
  return (
    <div className="space-y-4">
      {error && (
        <div className="border border-red-400/30 bg-red-400/5 px-3 py-2">
          <p className="font-mono text-[10px] text-red-500 dark:text-red-400">
            {error}
          </p>
        </div>
      )}

      <FormField
        label="Email Address"
        value={form.email}
        onChange={(v) => updateField("email", v)}
        placeholder="user@example.com"
      />

      <div className="grid grid-cols-2 gap-3">
        <FormField
          label="IMAP Host"
          value={form.imap_host}
          onChange={(v) => updateField("imap_host", v)}
          placeholder="imap.gmail.com"
        />
        <FormField
          label="IMAP Port"
          value={String(form.imap_port)}
          onChange={(v) => updateField("imap_port", parseInt(v) || 993)}
          placeholder="993"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <FormField
          label="SMTP Host"
          value={form.smtp_host}
          onChange={(v) => updateField("smtp_host", v)}
          placeholder="smtp.gmail.com"
        />
        <FormField
          label="SMTP Port"
          value={String(form.smtp_port)}
          onChange={(v) => updateField("smtp_port", parseInt(v) || 587)}
          placeholder="587"
        />
      </div>

      <FormField
        label="Username"
        value={form.username}
        onChange={(v) => updateField("username", v)}
        placeholder="user@example.com"
      />

      <FormField
        label="Password"
        value={form.password}
        onChange={(v) => updateField("password", v)}
        placeholder="••••••••"
        type="password"
      />

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="font-mono text-[10px] tracking-widest uppercase bg-charcoal dark:bg-cream text-cream dark:text-charcoal px-4 py-2 hover:bg-charcoal/80 dark:hover:bg-cream/80 transition-colors cursor-pointer disabled:opacity-40"
        >
          {isSaving ? "SAVING..." : "SAVE CREDENTIALS"}
        </button>
        {isEditing && (
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="font-mono text-[10px] tracking-wider uppercase text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream transition-colors cursor-pointer px-3 py-2"
          >
            CANCEL
          </button>
        )}
      </div>
    </div>
  );
}

// ── Internal sub-components ──────────────────────────────────────────

function FormField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <div>
      <label className="block font-mono text-[10px] tracking-wider uppercase text-charcoal/50 dark:text-cream/50 mb-1">
        {label}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="
          w-full font-mono text-xs
          text-charcoal dark:text-cream
          bg-transparent
          border border-charcoal/15 dark:border-cream/15
          px-3 py-2
          placeholder:text-charcoal/20 dark:placeholder:text-cream/20
          focus:outline-none focus:border-charcoal/40 dark:focus:border-cream/40
          transition-colors
        "
      />
    </div>
  );
}
