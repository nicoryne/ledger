import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "../services/credentials";
import { FeatureHelpModal } from "./FeatureHelpModal";

interface OAuthTokens {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  email?: string;
}

export function IntegrationsPanel() {
  const [isConnecting, setIsConnecting] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [connectedEmail, setConnectedEmail] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    // Check if we are already connected via OAuth
    invoke<any>("get_credential_status")
      .then((status) => {
        if (status.configured && status.email) {
          setConnectedEmail(status.email);
        }
      })
      .catch(console.error);
  }, []);

  const handleConnectGoogle = async () => {
    if (!isTauri()) {
      setStatusMsg("OAuth requires the Tauri desktop app.");
      return;
    }
    
    setIsConnecting(true);
    setStatusMsg("Opening browser for Google authorization...");

    try {
      const tokens: OAuthTokens = await invoke("start_oauth_flow", { provider: "google" });
      
      setStatusMsg("Authorization successful! Saving credentials...");
      
      const email = tokens.email || "user@gmail.com";
      
      // Save credentials using the access token as the "password"
      await invoke("save_credentials", {
        credentials: {
          email: email,
          imap_host: "imap.gmail.com",
          imap_port: 993,
          smtp_host: "smtp.gmail.com",
          smtp_port: 465,
          username: email,
          password: tokens.access_token,
          is_oauth: true,
          refresh_token: tokens.refresh_token,
          expires_at: tokens.expires_in ? Math.floor(Date.now() / 1000) + tokens.expires_in : null,
        }
      });

      setConnectedEmail(email);
      setStatusMsg("Successfully connected to Google Workspace.");
      
    } catch (e) {
      console.error(e);
      setStatusMsg(`Connection failed: ${String(e)}`);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await invoke("delete_credentials");
      setConnectedEmail(null);
      setStatusMsg("Disconnected successfully.");
    } catch (e) {
      setStatusMsg(`Disconnect failed: ${String(e)}`);
    }
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-cream dark:bg-charcoal-deep">
      {/* Header */}
      <div className="flex-shrink-0 px-8 py-6 border-b border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid">
        <h1 className="font-serif text-2xl text-charcoal dark:text-cream flex items-center gap-3">
          Integrations
          <button onClick={() => setHelpOpen(true)} className="w-5 h-5 flex items-center justify-center rounded-full border border-charcoal/20 dark:border-cream/20 hover:text-accent hover:border-accent transition-colors font-mono text-xs cursor-pointer" title="Integrations Guide">?</button>
        </h1>
        <p className="font-mono text-[10px] text-charcoal/40 dark:text-cream/40 mt-2 uppercase tracking-widest">
          Connect Third-Party Services
        </p>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto p-8">
        <div className="max-w-3xl mx-auto space-y-8">
        
        {/* Email Integration Card */}
        <div className="max-w-2xl border border-charcoal/10 dark:border-cream/10 bg-white dark:bg-charcoal/50 p-6 shadow-sm">
          <div className="flex items-start justify-between mb-6">
            <div>
              <h2 className="font-serif text-lg text-charcoal dark:text-cream">Email Provider</h2>
              <p className="font-mono text-xs text-charcoal/50 dark:text-cream/50 mt-1">
                Connect your inbox to enable Human-in-the-Loop Auto-Drafting.
              </p>
            </div>
            <span className="font-mono text-2xl text-charcoal/20 dark:text-cream/20">[MSG]</span>
          </div>

          {connectedEmail ? (
            <div className="bg-green-500/10 border border-green-500/20 p-4 flex items-center justify-between">
              <div>
                <p className="font-mono text-xs text-green-700 dark:text-green-400 font-medium">Connected Account</p>
                <p className="font-serif text-sm text-charcoal dark:text-cream mt-1">{connectedEmail}</p>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                className="font-mono text-[10px] uppercase tracking-wider text-red-500 hover:text-red-700 dark:hover:text-red-400 cursor-pointer transition-colors"
              >
                Disconnect
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                onClick={handleConnectGoogle}
                disabled={isConnecting}
                className="w-full py-3 border border-charcoal/20 dark:border-cream/20 hover:bg-charcoal/5 dark:hover:bg-cream/5 transition-colors cursor-pointer disabled:opacity-50 text-center"
              >
                <span className="font-serif font-medium text-charcoal dark:text-cream">
                  Connect Google Workspace / Gmail
                </span>
              </button>

              <button
                type="button"
                disabled
                className="w-full py-3 border border-charcoal/20 dark:border-cream/20 opacity-40 cursor-not-allowed text-center"
                title="Coming Soon"
              >
                <span className="font-serif font-medium text-charcoal dark:text-cream">
                  Connect Microsoft Outlook (Coming Soon)
                </span>
              </button>
            </div>
          )}

          {statusMsg && (
            <p className="font-mono text-[10px] text-accent mt-4">
              {statusMsg}
            </p>
          )}
        </div>

        {/* Note on Data Privacy */}
        <div className="max-w-2xl bg-accent/5 border border-accent/20 p-4">
           <h3 className="font-mono text-[10px] uppercase tracking-widest text-accent mb-2">Privacy Notice</h3>
           <p className="font-serif text-sm text-charcoal/70 dark:text-cream/70">
             Project Ledger uses local loopback OAuth. This means your authorization tokens are requested and stored completely offline on your device. We do not proxy your authentication through any remote servers, ensuring strict privacy.
           </p>
          </div>
        </div>
      </div>
      
      <FeatureHelpModal
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Integrations Guide"
        description="Connect third-party cloud services to allow the local AI to sync and index your remote data."
        tips={[
          { icon: "[CLOUD]", title: "OAuth Sync", desc: "Connect Google Workspace or Microsoft to allow the AI to read your remote emails and calendar events locally." },
          { icon: "[SECURE]", title: "Secure Storage", desc: "All credentials are saved securely in your system's native keychain, never sent to external AI servers." }
        ]}
      />
    </div>
  );
}
