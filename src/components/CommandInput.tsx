import { useState, useCallback, type FormEvent, type KeyboardEvent } from "react";
import { VoiceToggle } from "./VoiceToggle";
import { AttachmentModal, type Attachment } from "./AttachmentModal";

interface CommandInputProps {
  onSubmit: (text: string, attachments: Attachment[]) => void;
  onCancel?: () => void;
  disabled?: boolean;
  selectedChatModel?: string;
  onChangeChatModel?: (model: string) => void;
}

/**
 * CommandInput — Anchored input block at the bottom of the viewport.
 *
 * Contains:
 * - Voice toggle (inline left)
 * - Text input (monospace, expanding)
 * - Submit indicator
 *
 * Heavy top border, cream-dark background, all JetBrains Mono.
 */
export function CommandInput({ onSubmit, onCancel, disabled, selectedChatModel, onChangeChatModel }: CommandInputProps) {
  const [baseValue, setBaseValue] = useState("");
  const [transcribedValue, setTranscribedValue] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isAttachmentModalOpen, setIsAttachmentModalOpen] = useState(false);

  const displayValue = baseValue + (baseValue && !baseValue.endsWith(" ") && transcribedValue ? " " : "") + transcribedValue;

  const handleSubmit = useCallback(
    (e?: FormEvent) => {
      e?.preventDefault();
      const trimmed = displayValue.trim();
      if (!trimmed && attachments.length === 0) return;
      onSubmit(trimmed, attachments);
      setBaseValue("");
      setTranscribedValue("");
      setAttachments([]);
    },
    [displayValue, attachments, onSubmit],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSubmit();
      }
    },
    [handleSubmit],
  );

  const handleTranscription = useCallback((text: string, isPartial: boolean) => {
    setTranscribedValue(text);
    if (!isPartial) {
      setBaseValue(prev => prev + (prev && !prev.endsWith(" ") && text ? " " : "") + text);
      setTranscribedValue("");
    }
  }, []);

  return (
    <footer
      id="command-input-block"
      className="
        flex-shrink-0
        border-t border-charcoal/30 dark:border-cream/15
        bg-cream-dark dark:bg-charcoal-mid
      "
    >
      {/* Top bar: status */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-charcoal/10 dark:border-cream/10">
        <div>
          {selectedChatModel && onChangeChatModel && (
            <select 
              value={selectedChatModel}
              onChange={(e) => {
                onChangeChatModel(e.target.value);
                localStorage.setItem("chatModel", e.target.value);
              }}
              className="bg-cream dark:bg-charcoal border border-charcoal/20 dark:border-cream/20 text-charcoal/80 dark:text-cream/80 hover:border-accent focus:border-accent text-[10px] font-mono outline-none cursor-pointer appearance-none px-2 py-1 rounded-sm pr-6 relative transition-colors shadow-sm"
              style={{ backgroundImage: "url(\"data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22292.4%22%20height%3D%22292.4%22%3E%3Cpath%20fill%3D%22%23666%22%20d%3D%22M287%2069.4a17.6%2017.6%200%200%200-13-5.4H18.4c-5%200-9.3%201.8-12.9%205.4A17.6%2017.6%200%200%200%200%2082.2c0%205%201.8%209.3%205.4%2012.9l128%20127.9c3.6%203.6%207.8%205.4%2012.8%205.4s9.2-1.8%2012.8-5.4L287%2095c3.5-3.5%205.4-7.8%205.4-12.8%200-5-1.9-9.2-5.5-12.8z%22%2F%3E%3C%2Fsvg%3E\")", backgroundRepeat: "no-repeat", backgroundPosition: "right 6px center", backgroundSize: "0.5rem auto" }}
            >
              <option className="bg-cream dark:bg-charcoal text-charcoal dark:text-cream" value="gemma2:2b">Tier 1: Edge (gemma2:2b)</option>
              <option className="bg-cream dark:bg-charcoal text-charcoal dark:text-cream" value="llama3.2:3b">Tier 2: Pro (llama3.2:3b)</option>
              <option className="bg-cream dark:bg-charcoal text-charcoal dark:text-cream" value="gemma3:12b">Tier 3: Ultra (gemma3:12b)</option>
            </select>
          )}
        </div>
        <span className="font-mono text-[10px] tracking-[0.25em] uppercase text-charcoal/30 dark:text-cream/30">
          {disabled ? "THINKING..." : (displayValue.trim() ? "READY" : "AWAITING INPUT")}
        </span>
      </div>

      {/* Input row */}
      <form onSubmit={handleSubmit} className="flex items-end p-3 gap-3">
        {/* Input container */}
        <div
          className="
            flex-1 flex flex-col
            border border-charcoal/20 dark:border-cream/20
            bg-cream dark:bg-charcoal-deep
            command-input-container
            transition-colors duration-150
            relative
          "
        >
          {/* Attachment Shelf */}
          {attachments.length > 0 && (
            <div className="w-full flex flex-wrap gap-2 px-3 pt-3">
              {attachments.map(att => (
                <div key={att.id} className="flex items-center gap-2 px-2 py-1 bg-charcoal/5 dark:bg-cream/5 border border-charcoal/10 dark:border-cream/10 rounded-sm">
                  <span className="font-mono text-[10px] text-charcoal/70 dark:text-cream/70 flex items-center gap-1.5">
                    <span className="text-[10px] opacity-70 font-mono tracking-wider">{att.type === 'email' ? '[EMAIL]' : '[DOC]'}</span>
                    <span className="truncate max-w-[200px]">{att.name}</span>
                  </span>
                  <button 
                    type="button"
                    onClick={() => setAttachments(prev => prev.filter(a => a.id !== att.id))}
                    className="text-[10px] text-red-500/70 hover:text-red-500 cursor-pointer pl-2 ml-1 border-l border-charcoal/10 dark:border-cream/10"
                    title="Remove attachment"
                  >
                    X
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex w-full items-end relative">
            {/* Prompt prefix */}
            <label
              htmlFor="command-input"
              className="
                font-mono text-sm font-semibold tracking-wider
                text-charcoal/50 dark:text-cream/50
                pl-3 pr-2 py-3
                select-none
                flex-shrink-0
              "
            >
              {">_"}
            </label>

            {/* Text area */}
            <textarea
              id="command-input"
              value={displayValue}
              onChange={(e) => {
                setBaseValue(e.target.value);
                setTranscribedValue(""); // Clear transcription if user manually types
              }}
              onKeyDown={handleKeyDown}
              disabled={disabled}
              placeholder={disabled ? "Please wait..." : "Type a command..."}
              rows={1}
              className="
                flex-1
                font-mono text-sm
                text-charcoal dark:text-cream
                bg-transparent
                py-3 pr-16
                resize-none
                placeholder:text-charcoal/25 dark:placeholder:text-cream/25
                focus:outline-none
                leading-relaxed
              "
              autoComplete="off"
              spellCheck={false}
            />
            
            <div className="absolute right-2 bottom-2 flex items-center gap-1">
              <button 
                type="button" 
                onClick={() => setIsAttachmentModalOpen(true)}
                className="p-1.5 text-charcoal/40 dark:text-cream/40 hover:text-accent transition-colors cursor-pointer"
                title="Attach File or Email"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"></path></svg>
              </button>
              <VoiceToggle onTranscriptionComplete={handleTranscription} />
            </div>
          </div>
        </div>

        {/* Submit or Cancel button */}
        {disabled && onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="
              font-mono text-xs tracking-widest uppercase
              px-4 py-3
              text-red-500/70 hover:text-red-500
              transition-colors duration-150
              cursor-pointer
              flex-shrink-0
              mb-[1px]
            "
          >
            STOP X
          </button>
        ) : (
          <button
            type="submit"
            disabled={(!displayValue.trim() && attachments.length === 0) || disabled}
            className="
              font-mono text-xs tracking-widest uppercase
              px-4 py-3
              text-charcoal/40 dark:text-cream/40
              hover:text-charcoal dark:hover:text-cream
              disabled:text-charcoal/15 dark:disabled:text-cream/15
              disabled:cursor-default
              transition-colors duration-150
              cursor-pointer
              flex-shrink-0
              mb-[1px]
            "
          >
            SEND ↵
          </button>
        )}
      </form>

      <AttachmentModal 
        isOpen={isAttachmentModalOpen} 
        onClose={() => setIsAttachmentModalOpen(false)} 
        onAttach={(att) => setAttachments(prev => [...prev.filter(a => a.id !== att.id), att])} 
      />
    </footer>
  );
}
