import { useState, useCallback } from "react";
import type { Conversation } from "../services/conversations";

// ── Types ────────────────────────────────────────────────────────────

interface ConversationListProps {
  isOpen: boolean;
  onClose: () => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onDeleteConversation: (id: string) => void;
}

// ── Helpers ──────────────────────────────────────────────────────────

/** Format an ISO date string into a relative time label. */
function relativeTime(dateStr: string): string {
  try {
    // Handle both "YYYY-MM-DD HH:MM:SS" (SQLite) and ISO formats
    const date = new Date(dateStr.replace(" ", "T") + (dateStr.includes("Z") ? "" : "Z"));
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    const diffHr = Math.floor(diffMs / 3600000);
    const diffDay = Math.floor(diffMs / 86400000);

    if (diffMin < 1) return "Just now";
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHr < 24) return `${diffHr}h ago`;
    if (diffDay < 7) return `${diffDay}d ago`;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  } catch {
    return dateStr;
  }
}

/** Format message count into a human-readable size label. */
function sizeLabel(count: number): string {
  if (count === 0) return "empty";
  if (count === 1) return "1 msg";
  return `${count} msgs`;
}

// ── Component ────────────────────────────────────────────────────────

/**
 * ConversationList — Slide-out panel showing all past conversations.
 *
 * Anchored to the left of the sidebar rail (same pattern as SettingsPanel).
 * Each entry shows title, relative time, and message count as a size label.
 * Active conversation is highlighted. Includes delete with confirmation.
 */
export function ConversationList({
  isOpen,
  onClose,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
}: ConversationListProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleDelete = useCallback(
    (id: string) => {
      onDeleteConversation(id);
      setConfirmDeleteId(null);
    },
    [onDeleteConversation],
  );

  const handleSelect = useCallback(
    (id: string) => {
      onSelectConversation(id);
      onClose();
    },
    [onSelectConversation, onClose],
  );

  return (
    <>
      {/* Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-charcoal/20 dark:bg-black/40 z-30"
          onClick={onClose}
        />
      )}

      {/* Panel */}
      <aside
        id="conversation-list-panel"
        className={`
          fixed top-0 left-11 h-full w-80
          bg-cream dark:bg-charcoal-mid
          border-r border-charcoal/15 dark:border-cream/10
          z-40
          transition-all duration-300 ease-out
          overflow-hidden
          ${isOpen ? "translate-x-0 visible opacity-100" : "-translate-x-full invisible opacity-0 pointer-events-none"}
          flex flex-col
        `}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-charcoal/10 dark:border-cream/10">
          <h2 className="font-mono text-xs tracking-[0.25em] uppercase text-charcoal/60 dark:text-cream/60">
            Conversations
          </h2>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onNewConversation();
                onClose();
              }}
              className="
                font-mono text-[10px] tracking-widest uppercase
                text-accent-dim hover:text-accent
                transition-colors cursor-pointer
              "
            >
              ＋ NEW
            </button>
            <button
              type="button"
              onClick={onClose}
              className="font-mono text-sm text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream transition-colors cursor-pointer"
              aria-label="Close conversation list"
            >
              X
            </button>
          </div>
        </div>

        {/* Conversation entries */}
        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="font-mono text-xs text-charcoal/30 dark:text-cream/30">
                No conversations yet.
              </p>
              <p className="font-mono text-[10px] text-charcoal/20 dark:text-cream/20 mt-2">
                Type below to begin.
              </p>
            </div>
          ) : (
            <ul className="py-2">
              {conversations.map((conv) => (
                <ConversationEntry
                  key={conv.id}
                  conversation={conv}
                  isActive={conv.id === activeConversationId}
                  isConfirmingDelete={confirmDeleteId === conv.id}
                  onSelect={() => handleSelect(conv.id)}
                  onRequestDelete={() => setConfirmDeleteId(conv.id)}
                  onConfirmDelete={() => handleDelete(conv.id)}
                  onCancelDelete={() => setConfirmDeleteId(null)}
                />
              ))}
            </ul>
          )}
        </div>

        {/* Footer — conversation count */}
        <div className="px-6 py-3 border-t border-charcoal/10 dark:border-cream/10">
          <p className="font-mono text-[10px] tracking-wider text-charcoal/25 dark:text-cream/25">
            {conversations.length} conversation{conversations.length !== 1 ? "s" : ""}
          </p>
        </div>
      </aside>
    </>
  );
}

// ── ConversationEntry ────────────────────────────────────────────────

interface ConversationEntryProps {
  conversation: Conversation;
  isActive: boolean;
  isConfirmingDelete: boolean;
  onSelect: () => void;
  onRequestDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

function ConversationEntry({
  conversation,
  isActive,
  isConfirmingDelete,
  onSelect,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}: ConversationEntryProps) {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <li
      className={`
        relative group
        border-b border-charcoal/5 dark:border-cream/5
        transition-colors duration-150
        ${isActive
          ? "bg-cream-dark/80 dark:bg-charcoal-light/80 border-l-2 border-l-accent"
          : "hover:bg-charcoal/3 dark:hover:bg-cream/3 border-l-2 border-l-transparent"
        }
      `}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        if (isConfirmingDelete) onCancelDelete();
      }}
    >
      {isConfirmingDelete ? (
        /* Delete confirmation inline */
        <div className="px-6 py-4 flex items-center justify-between">
          <span className="font-mono text-xs text-charcoal/60 dark:text-cream/60">
            Delete?
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onConfirmDelete}
              className="
                font-mono text-[10px] tracking-wider uppercase
                text-red-600 dark:text-red-400
                hover:text-red-800 dark:hover:text-red-300
                transition-colors cursor-pointer
              "
            >
              YES
            </button>
            <button
              type="button"
              onClick={onCancelDelete}
              className="
                font-mono text-[10px] tracking-wider uppercase
                text-charcoal/40 dark:text-cream/40
                hover:text-charcoal dark:hover:text-cream
                transition-colors cursor-pointer
              "
            >
              NO
            </button>
          </div>
        </div>
      ) : (
        /* Normal entry */
        <button
          type="button"
          onClick={onSelect}
          className="w-full text-left px-6 py-4 cursor-pointer focus:outline-none"
        >
          {/* Title */}
          <p
            className={`
              font-serif text-sm leading-snug truncate
              ${isActive
                ? "text-charcoal dark:text-cream font-medium"
                : "text-charcoal/70 dark:text-cream/70"
              }
            `}
          >
            {conversation.title}
          </p>

          {/* Meta: time + size */}
          <div className="flex items-center gap-3 mt-1.5">
            <span className="font-mono text-[10px] tracking-wider text-charcoal/30 dark:text-cream/30">
              {relativeTime(conversation.updated_at)}
            </span>
            <span className="font-mono text-[10px] tracking-wider text-charcoal/20 dark:text-cream/20">
              ·
            </span>
            <span className="font-mono text-[10px] tracking-wider text-charcoal/25 dark:text-cream/25">
              {sizeLabel(conversation.message_count)}
            </span>
          </div>
        </button>
      )}

      {/* Delete button — appears on hover (only when not confirming) */}
      {isHovered && !isConfirmingDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRequestDelete();
          }}
          className="
            absolute top-4 right-4
            font-mono text-xs
            text-charcoal/20 dark:text-cream/20
            hover:text-charcoal/60 dark:hover:text-cream/60
            transition-colors cursor-pointer
          "
          aria-label={`Delete conversation: ${conversation.title}`}
        >
          X
        </button>
      )}
    </li>
  );
}
