import { useState, useEffect } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { readFile } from "@tauri-apps/plugin-fs";
import * as mammoth from "mammoth";
import DOMPurify from "dompurify";
import { getEmails, getEmailById, type EmailSummary } from "../services/email";
import { readSpreadsheet } from "../services/files";
import { extractTextFromFile } from "../services/extractor";
import { listGDriveFiles, downloadGDriveFile, type GDriveFile } from "../services/gdrive";

export type Attachment = {
  type: 'email' | 'file';
  id: string;
  name: string;
  content: string;
};

interface AttachmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAttach: (attachment: Attachment) => void;
}

export function AttachmentModal({ isOpen, onClose, onAttach }: AttachmentModalProps) {
  const [activeTab, setActiveTab] = useState<'files' | 'emails'>('files');
  const [emails, setEmails] = useState<EmailSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // GDrive state
  const [showGDriveList, setShowGDriveList] = useState(false);
  const [gdriveFiles, setGDriveFiles] = useState<GDriveFile[]>([]);
  const [gdriveSearch, setGDriveSearch] = useState("");
  const [isGDriveLoading, setIsGDriveLoading] = useState(false);

  useEffect(() => {
    if (isOpen && activeTab === 'emails') {
      loadEmails();
    }
  }, [isOpen, activeTab]);

  const loadEmails = async () => {
    setIsLoading(true);
    setError(null);
    try {
      // Fetch latest 20 emails
      const data = await getEmails("INBOX", 20, 0);
      setEmails(data);
    } catch (e) {
      setError(String(e));
    } finally {
      setIsLoading(false);
    }
  };

  const handleAttachFile = async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{
          name: "Supported Files",
          extensions: ["txt", "md", "csv", "xlsx", "pdf", "docx"]
        }]
      });

      if (selected && typeof selected === 'string') {
        setIsLoading(true);
        setError(null);

        const ext = selected.split('.').pop()?.toLowerCase() || '';
        const name = selected.split(/[/\\]/).pop() || selected;
        let content = "";

        if (['csv', 'xlsx'].includes(ext)) {
          const result = await readSpreadsheet(selected);
          content = `Spreadsheet: ${result.file_name}\n${result.headers.join(', ')}\n`;
          for (const row of result.rows) {
            content += row.join(', ') + '\n';
          }
        } else if (ext === 'docx') {
          const fileData = await readFile(selected);
          const result = await mammoth.extractRawText({ arrayBuffer: fileData.buffer });
          content = result.value;
        } else {
          // For pdf, txt, md, use the existing extractor
          content = await extractTextFromFile(selected, () => {});
        }

        onAttach({
          type: 'file',
          id: selected,
          name,
          content
        });
        onClose();
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setIsLoading(false);
    }
  };

  const handleAttachEmail = async (summary: EmailSummary) => {
    setIsLoading(true);
    setError(null);
    try {
      const fullEmail = await getEmailById(summary.id);
      if (!fullEmail) throw new Error("Email not found");

      const content = `From: ${fullEmail.from_addr}\nTo: ${fullEmail.to_addr}\nSubject: ${fullEmail.subject}\nDate: ${fullEmail.date}\n\n${fullEmail.body_text}`;
      
      onAttach({
        type: 'email',
        id: fullEmail.message_id,
        name: fullEmail.subject || "No Subject",
        content
      });
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setIsLoading(false);
    }
  };

  const loadGDriveFiles = async (query?: string) => {
    setIsGDriveLoading(true);
    setError(null);
    try {
      const files = await listGDriveFiles(query);
      setGDriveFiles(files);
    } catch (e) {
      setError(String(e));
    } finally {
      setIsGDriveLoading(false);
    }
  };

  const handleBrowseGDrive = async () => {
    setShowGDriveList(true);
    setGDriveSearch("");
    await loadGDriveFiles();
  };

  const handleSearchGDrive = () => {
    loadGDriveFiles(gdriveSearch);
  };

  const handleAttachGDriveFile = async (file: GDriveFile) => {
    setIsGDriveLoading(true);
    setError(null);
    try {
      const localPath = await downloadGDriveFile(file);
      const ext = localPath.split('.').pop()?.toLowerCase() || '';
      let content = "";
      
      if (['csv', 'xlsx'].includes(ext)) {
        const result = await readSpreadsheet(localPath);
        content = `Spreadsheet: ${result.file_name}\n${result.headers.join(', ')}\n`;
        for (const row of result.rows) {
          content += row.join(', ') + '\n';
        }
      } else if (ext === 'docx') {
        const fileData = await readFile(localPath);
        const result = await mammoth.extractRawText({ arrayBuffer: fileData.buffer });
        content = result.value;
      } else {
        content = await extractTextFromFile(localPath, () => {});
      }

      onAttach({
        type: 'file',
        id: localPath,
        name: file.name,
        content
      });
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setIsGDriveLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/80 dark:bg-black/80 p-4">
      <div className="bg-cream dark:bg-charcoal-deep border border-charcoal/10 dark:border-cream/10 w-full max-w-xl flex flex-col shadow-2xl max-h-[80vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid">
          <h3 className="font-serif text-lg text-charcoal dark:text-cream">Attach to Context</h3>
          <button 
            onClick={onClose}
            className="font-mono text-sm text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream"
          >
            X
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-charcoal/10 dark:border-cream/10">
          <button 
            onClick={() => { setActiveTab('files'); setShowGDriveList(false); }}
            className={`flex-1 py-3 font-mono text-xs tracking-widest uppercase ${activeTab === 'files' ? 'text-accent border-b-2 border-accent bg-charcoal/5 dark:bg-cream/5' : 'text-charcoal/50 dark:text-cream/50 hover:bg-charcoal/5 dark:hover:bg-cream/5'}`}
          >
            File
          </button>
          <button 
            onClick={() => { setActiveTab('emails'); setShowGDriveList(false); }}
            className={`flex-1 py-3 font-mono text-xs tracking-widest uppercase ${activeTab === 'emails' ? 'text-accent border-b-2 border-accent bg-charcoal/5 dark:bg-cream/5' : 'text-charcoal/50 dark:text-cream/50 hover:bg-charcoal/5 dark:hover:bg-cream/5'}`}
          >
            Recent Email
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 flex flex-col relative min-h-[300px]">
          {error && (
             <div className="mb-4 border border-red-400/30 bg-red-400/5 px-3 py-2 text-left">
               <p className="font-mono text-[10px] text-red-500 dark:text-red-400">
                 {error}
               </p>
             </div>
          )}

          {activeTab === 'files' && !showGDriveList && (
            <div className="flex-1 flex flex-col items-center justify-center text-center">
              <span className="text-sm font-mono tracking-widest mb-4 opacity-50">[FILES]</span>
              <p className="font-serif text-charcoal/70 dark:text-cream/70 mb-6 max-w-sm">
                Attach a document so the AI can read its exact contents directly.
              </p>
              <div className="flex items-center gap-3">
                <button
                  onClick={handleAttachFile}
                  disabled={isLoading}
                  className="font-mono text-xs tracking-widest uppercase bg-charcoal dark:bg-cream text-cream dark:text-charcoal px-6 py-3 hover:bg-charcoal/80 dark:hover:bg-cream/80 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isLoading ? "PROCESSING..." : "BROWSE LOCAL"}
                </button>
                <button
                  onClick={handleBrowseGDrive}
                  disabled={isLoading}
                  className="font-mono text-xs tracking-widest uppercase border border-charcoal/20 dark:border-cream/20 text-charcoal dark:text-cream px-6 py-3 hover:bg-charcoal/5 dark:hover:bg-cream/5 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  BROWSE GDRIVE
                </button>
              </div>
            </div>
          )}

          {activeTab === 'files' && showGDriveList && (
            <div className="flex-1 flex flex-col h-full absolute inset-0 bg-cream dark:bg-charcoal-deep">
              <div className="px-4 py-3 border-b border-charcoal/10 dark:border-cream/10 flex gap-2 shrink-0">
                <button 
                  onClick={() => setShowGDriveList(false)}
                  className="px-3 text-charcoal/50 dark:text-cream/50 hover:text-charcoal dark:hover:text-cream"
                >
                  ←
                </button>
                <input 
                  type="text" 
                  placeholder="Search drive..." 
                  value={gdriveSearch}
                  onChange={e => setGDriveSearch(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSearchGDrive()}
                  className="flex-1 font-mono text-sm px-3 py-2 border border-charcoal/20 dark:border-cream/20 bg-transparent text-charcoal dark:text-cream outline-none focus:border-accent transition-colors"
                />
                <button 
                  onClick={handleSearchGDrive}
                  className="px-4 py-2 bg-charcoal dark:bg-cream text-cream dark:text-charcoal font-mono text-xs tracking-wider uppercase hover:opacity-80 transition-opacity cursor-pointer"
                >
                  Search
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                {isGDriveLoading ? (
                  <div className="flex items-center justify-center h-32 font-mono text-xs text-charcoal/40 dark:text-cream/40 animate-pulse">
                    FETCHING FILES...
                  </div>
                ) : gdriveFiles.length === 0 ? (
                  <div className="flex items-center justify-center h-32 font-mono text-xs text-charcoal/40 dark:text-cream/40">
                    No compatible files found.
                  </div>
                ) : (
                  <div className="space-y-1">
                    {gdriveFiles.map(f => (
                      <button
                        key={f.id}
                        onClick={() => handleAttachGDriveFile(f)}
                        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-charcoal/5 dark:hover:bg-cream/5 text-left border border-transparent hover:border-charcoal/10 dark:hover:border-cream/10 transition-colors cursor-pointer"
                      >
                        <span className="text-xs font-mono opacity-60 w-8 text-center flex-shrink-0">
                          {f.mimeType.includes("document") ? "[DOC]" : f.mimeType.includes("spreadsheet") ? "[XLS]" : f.mimeType.includes("pdf") ? "[PDF]" : "[TXT]"}
                        </span>
                        <span className="font-serif text-sm text-charcoal/90 dark:text-cream/90 truncate flex-1">
                          {f.name}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'emails' && (
            <div className="flex-1 flex flex-col">
              {isLoading && emails.length === 0 ? (
                <div className="flex-1 flex items-center justify-center font-mono text-xs text-charcoal/40 dark:text-cream/40 animate-pulse">
                  FETCHING EMAILS...
                </div>
              ) : emails.length === 0 ? (
                <div className="flex-1 flex items-center justify-center font-mono text-xs text-charcoal/40 dark:text-cream/40">
                  No emails found.
                </div>
              ) : (
                <div className="space-y-1">
                  {emails.map(email => (
                    <button
                      key={email.id}
                      onClick={() => handleAttachEmail(email)}
                      disabled={isLoading}
                      className="w-full text-left p-3 border border-transparent hover:border-charcoal/10 dark:hover:border-cream/10 hover:bg-charcoal/5 dark:hover:bg-cream/5 transition-colors disabled:opacity-50"
                    >
                      <div className="flex items-baseline justify-between mb-1">
                        <span className="font-serif font-medium text-sm text-charcoal/90 dark:text-cream/90 truncate mr-4">
                          {email.from_addr}
                        </span>
                        <span className="font-mono text-[10px] text-charcoal/40 dark:text-cream/40 whitespace-nowrap">
                          {new Date(email.date).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-charcoal/60 dark:text-cream/60 truncate mb-1">
                        {email.subject || "No Subject"}
                      </div>
                      <div className="font-serif text-[11px] text-charcoal/40 dark:text-cream/40 truncate">
                        {email.snippet}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
