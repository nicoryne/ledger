import { useState, useCallback } from "react";
import { OllamaSetup } from "./OllamaSetup";
import { PersonaEditor } from "./PersonaEditor";
import { VoiceSettings } from "./VoiceSettings";

export type ViewType = "chat" | "email" | "files" | "integrations" | "calendar" | "canvas" | "persona";

interface SidebarProps {
  isDark: boolean;
  onToggleDark: () => void;
  isDeepThink: boolean;
  onToggleDeepThink: () => void;
  onOpenSettings: () => void;
  activeView: ViewType;
  onChangeView: (view: ViewType) => void;
  onToggleConversationList: () => void;
  onOpenAgents: () => void;
  onOpenInfoPanel: (tab: "faq" | "legal") => void;
  selectedChatModel: string;
  onChangeChatModel: (model: string) => void;
}

/**
 * Sidebar — Vertical folder-tab rail on the far left edge.
 *
 * Top section: view navigation tabs (Chat, Email, Files).
 * Bottom section: dark mode toggle, settings.
 * Each tab slides out on hover to reveal its full label.
 */
export function Sidebar({
  isDark,
  onToggleDark,
  isDeepThink,
  onToggleDeepThink,
  onOpenSettings,
  activeView,
  onChangeView,
  onToggleConversationList,
  onOpenAgents,
  onOpenInfoPanel,
  selectedChatModel,
  onChangeChatModel,
}: SidebarProps) {
  return (
    <nav
      id="sidebar-rail"
      className="
        flex-shrink-0 flex flex-col
        w-11
        py-6 gap-2
        border-r border-charcoal/10
        dark:border-cream/10
        bg-cream-dark dark:bg-charcoal-light
        z-20
      "
    >
      {/* View navigation tabs (top) */}
      <FolderTab
        id="tab-chat"
        icon="✎"
        label="CHAT"
        isActive={activeView === "chat"}
        onClick={() => {
          if (activeView === "chat") {
            onToggleConversationList();
          } else {
            onChangeView("chat");
          }
        }}
      />

      {/* Canvas View Toggle */}
      <FolderTab
        id="tab-canvas"
        icon="⧉"
        label="CANVAS"
        isActive={activeView === "canvas"}
        onClick={() => onChangeView("canvas")}
      />

      {/* Persona Studio Toggle */}
      <FolderTab
        id="tab-persona"
        icon="⎔"
        label="PERSONA"
        isActive={activeView === "persona"}
        onClick={() => onChangeView("persona")}
      />

      {/* Calendar View Toggle */}
      <FolderTab
        id="tab-calendar"
        icon="▦"
        label="CALENDAR"
        isActive={activeView === "calendar"}
        onClick={() => onChangeView("calendar")}
      />

      <FolderTab
        id="tab-email"
        icon="✉"
        label="EMAIL"
        isActive={activeView === "email"}
        onClick={() => onChangeView("email")}
      />

      <FolderTab
        id="tab-files"
        icon="⊞"
        label="FILES"
        isActive={activeView === "files"}
        onClick={() => onChangeView("files")}
      />

      {/* Spacer pushes utility tabs to bottom */}
      <div className="flex-1" />

      {/* Agents Toggle */}
      <FolderTab
        id="tab-agents"
        icon="◈"
        label="AGENTS"
        isActive={false}
        onClick={onOpenAgents}
      />

      {/* Integrations Toggle */}
      <FolderTab
        id="tab-integrations"
        icon="☍"
        label="INTEGRATIONS"
        isActive={activeView === "integrations"}
        onClick={() => onChangeView("integrations")}
      />

      <FolderTab
        id="tab-settings"
        icon="⚙"
        label="SETTINGS"
        onClick={onOpenSettings}
      />

      <FolderTab
        id="tab-faq"
        icon="?"
        label="FAQ"
        onClick={() => onOpenInfoPanel("faq")}
      />

      <FolderTab
        id="tab-legal"
        icon="§"
        label="LEGAL"
        onClick={() => onOpenInfoPanel("legal")}
      />

      <FolderTab
        id="tab-dark-mode"
        icon={isDark ? "◐" : "◑"}
        label={isDark ? "LIGHT" : "DARK"}
        isActive={isDark}
        onClick={onToggleDark}
      />
    </nav>
  );
}

/* ------------------------------------------------------------------ */

interface FolderTabProps {
  id: string;
  icon: string;
  label: string;
  isActive?: boolean;
  onClick: () => void;
}

/**
 * FolderTab — A single tab that looks like a folder tab protruding
 * from the sidebar edge. On hover it slides out and reveals its label.
 */
function FolderTab({ id, icon, label, isActive, onClick }: FolderTabProps) {
  const [isHovered, setIsHovered] = useState(false);

  const handleMouseEnter = useCallback(() => setIsHovered(true), []);
  const handleMouseLeave = useCallback(() => setIsHovered(false), []);

  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      aria-label={label}
      className={`
        relative
        flex items-center
        h-9
        font-mono text-xs tracking-wider uppercase
        cursor-pointer select-none
        transition-all duration-300 ease-out
        overflow-hidden whitespace-nowrap
        border border-charcoal/10 dark:border-cream/10
        ${
          isHovered
            ? "w-36 bg-cream dark:bg-charcoal-mid pl-3 pr-3 -translate-x-px border-r-0"
            : "w-9 bg-cream-dark dark:bg-charcoal-light pl-0 pr-0 translate-x-0"
        }
        ${
          isActive
            ? "text-accent"
            : "text-charcoal/50 dark:text-cream/50 hover:text-charcoal dark:hover:text-cream"
        }
      `}
    >
      {/* Icon — always visible, centered when collapsed */}
      <span
        className={`
          flex-shrink-0 text-sm
          transition-all duration-300 ease-out
          ${isHovered ? "w-5" : "w-full text-center"}
        `}
      >
        {icon}
      </span>

      {/* Label — fades in on hover */}
      <span
        className={`
          transition-all duration-300 ease-out
          ${
            isHovered
              ? "opacity-100 ml-2 max-w-28"
              : "opacity-0 ml-0 max-w-0"
          }
        `}
      >
        {label}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */

/**
 * SettingsPanel — Slide-out panel for settings (placeholder for Phase 2).
 */
interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  isDark: boolean;
  onToggleDark: () => void;
  isDeepThink: boolean;
  onToggleDeepThink: () => void;
  selectedChatModel: string;
  onChangeChatModel: (model: string) => void;
}

export function SettingsPanel({ isOpen, onClose, isDark, onToggleDark, isDeepThink, onToggleDeepThink, selectedChatModel, onChangeChatModel }: SettingsPanelProps) {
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
        id="settings-panel"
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
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="font-mono text-sm text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream transition-colors cursor-pointer"
            aria-label="Close settings"
          >
            ✕
          </button>
        </div>

        {/* Settings body */}
        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {/* Dark mode toggle */}
          <SettingsRow
            label="Dark Mode"
            description="Switch between light and dark editorial themes"
          >
            <ToggleSwitch isOn={isDark} onToggle={onToggleDark} id="setting-dark-mode" />
          </SettingsRow>

          <div className="border-t border-charcoal/5 dark:border-cream/5" />

          {/* Deep Think Mode toggle */}
          <SettingsRow
            label="Deep Think Mode (Reflection Engine)"
            description="Allows the AI to draft and self-critique its answer in the background before streaming."
          >
            <ToggleSwitch isOn={isDeepThink} onToggle={onToggleDeepThink} id="setting-deep-think" />
          </SettingsRow>

          <div className="border-t border-charcoal/5 dark:border-cream/5" />

          {/* Ollama Endpoint & Setup */}
          <SettingsRow
            label="Ollama AI Engine"
            description="Local inference server connection"
          >
            <span className="font-mono text-[10px] text-charcoal/30 dark:text-cream/30">
              ▾
            </span>
          </SettingsRow>
          <div className="pl-0 -mt-2">
            <OllamaSetup 
              selectedChatModel={selectedChatModel} 
              onChangeChatModel={onChangeChatModel} 
            />
          </div>

          <div className="border-t border-charcoal/5 dark:border-cream/5" />

          {/* Persona Editor */}
          <SettingsRow
            label="Persona Config"
            description="Define the AI's communication style and rules"
          >
            <span className="font-mono text-[10px] text-charcoal/30 dark:text-cream/30">
              ▾
            </span>
          </SettingsRow>
          <div className="pl-0 -mt-2">
            <PersonaEditor />
          </div>

          <div className="border-t border-charcoal/5 dark:border-cream/5" />

          {/* Voice Input */}
          <SettingsRow
            label="Voice Input"
            description="Microphone selection and hardware config"
          >
            <span className="font-mono text-[10px] text-charcoal/30 dark:text-cream/30">
              ▾
            </span>
          </SettingsRow>
          <div className="pl-0 -mt-2">
            <VoiceSettings />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-charcoal/10 dark:border-cream/10">
          <p className="font-mono text-[10px] tracking-wider text-charcoal/25 dark:text-cream/25">
            Project Ledger v0.1.0
          </p>
        </div>
      </aside>
    </>
  );
}

/* ------------------------------------------------------------------ */

function SettingsRow({
  label,
  description,
  children,
}: {
  label: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="font-mono text-xs font-medium text-charcoal/80 dark:text-cream/80">
          {label}
        </p>
        <p className="font-mono text-[10px] text-charcoal/35 dark:text-cream/35 mt-0.5">
          {description}
        </p>
      </div>
      <div className="flex-shrink-0 pt-0.5">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function ToggleSwitch({ isOn, onToggle, id }: { isOn: boolean; onToggle: () => void; id: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={isOn}
      onClick={onToggle}
      className={`
        relative w-10 h-5
        border transition-colors duration-200
        cursor-pointer
        ${
          isOn
            ? "bg-accent border-accent"
            : "bg-charcoal/10 dark:bg-cream/10 border-charcoal/20 dark:border-cream/20"
        }
      `}
    >
      <span
        className={`
          absolute top-0.5 w-3.5 h-3.5
          transition-all duration-200 ease-out
          ${
            isOn
              ? "left-5.5 bg-charcoal"
              : "left-0.5 bg-charcoal/40 dark:bg-cream/40"
          }
        `}
      />
    </button>
  );
}
