import { useState, useCallback, useEffect } from "react";
import { openPath } from "@tauri-apps/plugin-opener";
import {
  getEmails,
  getEmailById,
  pollEmails,
  searchEmails,
  type EmailSummary,
  type EmailRecord,
} from "../services/email";
import { isTauri } from "../services/credentials";
import { EmailReviewQueue } from "./EmailReviewQueue";
import { FeatureHelpModal } from "./FeatureHelpModal";

/**
 * EmailPanel — Transcript-style email list with detail view.
 *
 * Editorial aesthetic: serif subjects, mono metadata, thin dividers.
 * Supports email polling, listing, search, and individual viewing.
 */
export function EmailPanel() {
  const [emails, setEmails] = useState<EmailSummary[]>([]);
  const [selectedEmail, setSelectedEmail] = useState<EmailRecord | null>(null);
  const [isPolling, setIsPolling] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [pollResult, setPollResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedForBulk, setSelectedForBulk] = useState<Set<number>>(new Set());
  const [isReviewing, setIsReviewing] = useState(false);
  const [currentFolder, setCurrentFolder] = useState("INBOX");
  const [page, setPage] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const PAGE_SIZE = 50;

  // Load emails on mount or folder change
  useEffect(() => {
    loadEmails();
  }, [currentFolder, page]); // Added currentFolder and page to dependency array

  const loadEmails = useCallback(async () => {
    try {
      const data = await getEmails(currentFolder, PAGE_SIZE, page * PAGE_SIZE);
      setEmails(data);
      setError(null);
    } catch (e) {
      // Expected in browser mode
      if (isTauri()) {
        setError(e instanceof Error ? e.message : String(e));
      }
    }
  }, [currentFolder, page]);

  const handlePoll = useCallback(async () => {
    setIsPolling(true);
    setPollResult(null);
    setError(null);
    try {
      const result = await pollEmails(currentFolder);
      setPollResult(
        `Fetched ${result.total_fetched} emails from folder, ${result.new_emails} new.`,
      );
      await loadEmails();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsPolling(false);
    }
  }, [currentFolder, loadEmails]);

  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) {
      loadEmails();
      return;
    }
    try {
      const results = await searchEmails(searchQuery, 20);
      setEmails(results);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [searchQuery, loadEmails]);

  const handleSelectEmail = useCallback(async (id: number) => {
    try {
      const detail = await getEmailById(id);
      setSelectedEmail(detail);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const toggleBulkSelection = useCallback((id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedForBulk(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Review Queue View
  if (isReviewing) {
    return (
      <EmailReviewQueue 
        emailIds={Array.from(selectedForBulk)} 
        onClose={() => {
          setIsReviewing(false);
          setSelectedForBulk(new Set()); // Clear selection after review
        }}
        onSend={async (emailId, body) => {
           console.log(`Sending reply to ${emailId}: ${body}`);
           // E.g., await sendEmailReply(emailId, body);
        }}
      />
    );
  }

  // Detail view
  if (selectedEmail) {
    return (
      <EmailDetailView
        email={selectedEmail}
        onBack={() => setSelectedEmail(null)}
      />
    );
  }

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* Folder Sidebar */}
      <div className="w-48 flex-shrink-0 border-r border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid flex flex-col py-6">
        <h3 className="px-6 mb-4 font-mono text-[10px] tracking-widest uppercase text-charcoal/40 dark:text-cream/40">
          Folders
        </h3>
        <nav className="flex-1 flex flex-col space-y-1 px-3">
          {[
            { id: "INBOX", label: "Inbox" },
            { id: "[Gmail]/Sent Mail", label: "Sent" },
            { id: "[Gmail]/Spam", label: "Spam" },
            { id: "[Gmail]/Trash", label: "Trash" },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => {
                setCurrentFolder(f.id);
                setPage(0);
                setSelectedForBulk(new Set());
                setPollResult(null);
                setError(null);
              }}
              className={`
                w-full text-left px-3 py-2 rounded-sm
                font-mono text-xs tracking-wider cursor-pointer transition-colors
                ${
                  currentFolder === f.id
                    ? "bg-accent/10 text-accent font-medium"
                    : "text-charcoal/60 dark:text-cream/60 hover:bg-charcoal/5 dark:hover:bg-cream/5"
                }
              `}
            >
              {f.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Main Content Area */}
      <div
        id="email-panel"
        className="flex-1 overflow-y-auto flex flex-col"
      >
        {/* Header bar */}
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-b border-charcoal/10 dark:border-cream/10">
          <div className="flex items-center gap-4">
            <h2 className="font-mono text-xs tracking-[0.25em] uppercase text-charcoal/60 dark:text-cream/60 flex items-center gap-3">
              {currentFolder.replace("[Gmail]/", "")}
              <button onClick={() => setHelpOpen(true)} className="w-5 h-5 flex items-center justify-center rounded-full border border-charcoal/20 dark:border-cream/20 hover:text-accent hover:border-accent transition-colors font-mono text-xs cursor-pointer" title="Email Radar Guide">?</button>
            </h2>
          <span className="font-mono text-[10px] text-charcoal/30 dark:text-cream/30">
            {emails.length} messages
          </span>
        </div>

        <div className="flex items-center gap-3">
          {selectedForBulk.size > 0 && (
            <button
              type="button"
              onClick={() => setIsReviewing(true)}
              className="
                font-mono text-[10px] tracking-widest uppercase
                bg-accent text-cream
                px-4 py-1.5
                hover:bg-accent-dim
                transition-colors cursor-pointer
              "
            >
              Auto-Draft Replies ({selectedForBulk.size})
            </button>
          )}
          <button
            type="button"
            onClick={handlePoll}
            disabled={isPolling}
            className="
              font-mono text-[10px] tracking-widest uppercase
              border border-charcoal/15 dark:border-cream/15
              px-3 py-1.5
              text-charcoal/50 dark:text-cream/50
              hover:text-charcoal dark:hover:text-cream
              hover:border-charcoal/30 dark:hover:border-cream/30
              disabled:opacity-40
              transition-colors cursor-pointer
            "
          >
            {isPolling ? "REFRESHING..." : "⟳ REFRESH"}
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="flex-shrink-0 px-6 py-5 border-b border-charcoal/5 dark:border-cream/5">
        <div className="flex items-center gap-3">
          <span className="font-mono text-base text-charcoal/30 dark:text-cream/30">⌕</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            placeholder="Search emails..."
            className="
              flex-1 font-mono text-sm
              text-charcoal dark:text-cream
              bg-transparent
              placeholder:text-charcoal/20 dark:placeholder:text-cream/20
              focus:outline-none
            "
          />
        </div>
      </div>

      {/* Status messages */}
      {pollResult && (
        <div className="flex-shrink-0 px-6 py-2 bg-accent/5">
          <p className="font-mono text-[10px] text-accent tracking-wider">
            {pollResult}
          </p>
        </div>
      )}

      {error && (
        <div className="flex-shrink-0 px-6 py-2 bg-red-400/5">
          <p className="font-mono text-[10px] text-red-500 dark:text-red-400">
            {error}
          </p>
        </div>
      )}

      {/* Email list */}
      <div className="flex-1 overflow-y-auto flex flex-col">
        {emails.length === 0 ? (
          <EmailEmptyState />
        ) : (
          <>
            <div className="divide-y divide-charcoal/5 dark:divide-cream/5 flex-1">
              {emails.map((email) => (
                <EmailRow
                  key={email.id}
                  email={email}
                  isSelected={selectedForBulk.has(email.id)}
                  onToggleSelect={(e) => toggleBulkSelection(email.id, e)}
                  onClick={() => handleSelectEmail(email.id)}
                />
              ))}
            </div>
            <div className="flex-shrink-0 flex items-center justify-between px-6 py-4 border-t border-charcoal/10 dark:border-cream/10">
              <button
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                className="font-mono text-[10px] uppercase tracking-widest text-charcoal/60 dark:text-cream/60 disabled:opacity-30 hover:text-accent cursor-pointer transition-colors"
              >
                &larr; Previous
              </button>
              <span className="font-mono text-[10px] text-charcoal/40 dark:text-cream/40">
                Page {page + 1}
              </span>
              <button
                onClick={() => setPage((p) => p + 1)}
                disabled={emails.length < PAGE_SIZE}
                className="font-mono text-[10px] uppercase tracking-widest text-charcoal/60 dark:text-cream/60 disabled:opacity-30 hover:text-accent cursor-pointer transition-colors"
              >
                Next &rarr;
              </button>
            </div>
          </>
        )}
      </div>
    </div>
      <FeatureHelpModal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Email Radar Guide"
        description="The Email Radar connects to your local email database and uses background AI agents to automatically triage, draft replies, and summarize threads."
        tips={[
          { icon: "[!]", title: "Auto-Triage", desc: "The background Radar Agent automatically scans incoming emails and flags ones that need your attention." },
          { icon: "[EDIT]", title: "Auto-Draft Replies", desc: "Click the Auto-Draft button to have the AI write a contextual reply based on your Persona rules." },
          { icon: "[SEARCH]", title: "Offline Search", desc: "All emails are stored locally in SQLite, so searching is instant and works without an internet connection." }
        ]}
      />
    </div>
  );
}

// ── Sub-components ───────────────────────────────────────────────────

function EmailRow({
  email,
  isSelected,
  onToggleSelect,
  onClick,
}: {
  email: EmailSummary;
  isSelected: boolean;
  onToggleSelect: (e: React.MouseEvent) => void;
  onClick: () => void;
}) {
  return (
    <div
      className={`
        w-full text-left px-6 py-4 flex gap-4 items-start
        hover:bg-charcoal/3 dark:hover:bg-cream/3
        transition-colors cursor-pointer
        group relative
        ${isSelected ? "bg-accent/5 dark:bg-accent/10" : ""}
      `}
      onClick={onClick}
    >
      {/* Checkbox for bulk select and star indicator */}
      <div 
        className="mt-1 flex-shrink-0 cursor-pointer flex flex-col items-center gap-1.5"
        onClick={onToggleSelect}
      >
        <div className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors ${isSelected ? 'bg-accent border-accent text-cream' : 'border-charcoal/30 dark:border-cream/30 hover:border-charcoal/50 dark:hover:border-cream/50'}`}>
          {isSelected && <span className="text-[10px] leading-none mb-px">[OK]</span>}
        </div>
        {email.is_starred && (
          <span className="text-[10px] leading-none" title="Starred / Important">[*]</span>
        )}
      </div>
      
      {/* Content */}
      <div className="flex-1 min-w-0">
        {/* From + Date */}
        <div className="flex items-baseline justify-between gap-4 mb-1">
          <span
            className={`
              font-mono text-xs tracking-wider
              ${email.is_read ? "text-charcoal/40 dark:text-cream/40" : "text-charcoal/70 dark:text-cream/70 font-medium"}
            `}
          >
            {email.from_addr}
          </span>
          <time className="font-mono text-[10px] text-charcoal/25 dark:text-cream/25 flex-shrink-0">
            {formatEmailDate(email.date)}
          </time>
        </div>

        {/* Subject */}
        <p
          className={`
            font-serif text-sm leading-snug mb-1
            ${email.is_read ? "text-charcoal/50 dark:text-cream/50" : "text-charcoal dark:text-cream font-medium"}
          `}
        >
          {email.subject || "(No Subject)"}
        </p>

        {/* Snippet */}
        <p className="font-mono text-[10px] text-charcoal/30 dark:text-cream/30 line-clamp-1">
          {email.snippet}
        </p>
      </div>

      {/* Unread indicator */}
      {!email.is_read && (
        <div className="absolute left-1 top-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-accent rounded-full" />
      )}
    </div>
  );
}

function EmailDetailView({
  email,
  onBack,
}: {
  email: EmailRecord;
  onBack: () => void;
}) {
  const handleOpenAttachment = async (path: string | null) => {
    if (path) {
      try {
        await openPath(path);
      } catch (e) {
        console.error("Failed to open attachment:", e);
      }
    }
  };

  return (
    <div className="flex-1 overflow-y-auto flex flex-col">
      {/* Navigation */}
      <div className="flex-shrink-0 px-6 py-3 border-b border-charcoal/10 dark:border-cream/10">
        <button
          type="button"
          onClick={onBack}
          className="font-mono text-xs tracking-wider text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream transition-colors cursor-pointer"
        >
          ← BACK TO INBOX
        </button>
      </div>

      {/* Email header */}
      <div className="flex-shrink-0 px-6 md:px-12 py-6 border-b border-charcoal/10 dark:border-cream/10">
        <h1 className="font-serif text-2xl font-bold text-charcoal dark:text-cream mb-4">
          {email.subject || "(No Subject)"}
        </h1>

        <div className="space-y-1">
          <MetadataRow label="FROM" value={email.from_addr} />
          <MetadataRow label="TO" value={email.to_addr} />
          <MetadataRow label="DATE" value={formatEmailDate(email.date)} />
          <MetadataRow label="FOLDER" value={email.folder} />
        </div>
      </div>

      {/* Email body */}
      <div className="flex-1 px-6 md:px-12 py-6">
        <div className="w-full max-w-4xl">
          {email.body_html ? (
            <div 
               className="prose prose-sm dark:prose-invert font-serif text-charcoal/80 dark:text-cream/80 whitespace-normal break-words max-w-none [&_*]:!text-charcoal/90 dark:[&_*]:!text-cream/90 [&_*]:!bg-transparent"
               dangerouslySetInnerHTML={{ __html: email.body_html }}
            />
          ) : (
            <div className="prose prose-sm dark:prose-invert font-serif text-charcoal/80 dark:text-cream/80 whitespace-pre-wrap break-words max-w-none">
              {email.body_text}
            </div>
          )}
        </div>

        {/* Attachments Shelf */}
        {email.attachments && email.attachments.length > 0 && (
          <div className="mt-8 pt-6 border-t border-charcoal/10 dark:border-cream/10 max-w-4xl mx-auto">
            <h4 className="font-mono text-xs tracking-widest text-charcoal/40 dark:text-cream/40 mb-4 uppercase">Attachments ({email.attachments.length})</h4>
            <div className="flex flex-wrap gap-3">
              {email.attachments.map(att => (
                <button 
                  key={att.id}
                  onClick={() => handleOpenAttachment(att.local_path)}
                  className="flex items-center gap-3 px-4 py-3 bg-charcoal/3 dark:bg-cream/3 border border-charcoal/10 dark:border-cream/10 hover:border-accent hover:bg-accent/5 transition-all text-left group cursor-pointer rounded-sm"
                  title="Open Attachment"
                >
                  <span className="text-xs opacity-60 group-hover:opacity-100 transition-opacity">[FILE]</span>
                  <div className="flex flex-col min-w-0 max-w-[200px]">
                    <span className="font-serif text-sm text-charcoal/90 dark:text-cream/90 truncate">{att.filename}</span>
                    <span className="font-mono text-[10px] text-charcoal/40 dark:text-cream/40">{(att.size_bytes / 1024).toFixed(1)} KB</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function MetadataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="font-mono text-[10px] tracking-widest text-charcoal/30 dark:text-cream/30 w-12 flex-shrink-0">
        {label}
      </span>
      <span className="font-mono text-xs text-charcoal/70 dark:text-cream/70">
        {value}
      </span>
    </div>
  );
}

function EmailEmptyState() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-20">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-8 h-px bg-charcoal/15 dark:bg-cream/15" />
        <span className="font-mono text-[10px] text-charcoal/20 dark:text-cream/20">[MSG]</span>
        <div className="w-8 h-px bg-charcoal/15 dark:bg-cream/15" />
      </div>

      <p className="font-serif text-lg text-charcoal/40 dark:text-cream/40 mb-2">
        No emails yet
      </p>
      <p className="font-mono text-[10px] text-charcoal/25 dark:text-cream/25 tracking-wider max-w-xs">
        Configure your email credentials in Integrations,
        then click "REFRESH" to poll your inbox.
      </p>
    </div>
  );
}

// ── Utilities ────────────────────────────────────────────────────────

function formatEmailDate(dateStr: string): string {
  if (!dateStr) return "";
  try {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;

    const now = new Date();
    const isToday =
      date.getDate() === now.getDate() &&
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear();

    if (isToday) {
      return date.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
    }

    return date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}
