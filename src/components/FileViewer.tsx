import { useState, useCallback, useEffect } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { readFile } from "@tauri-apps/plugin-fs";
import * as mammoth from "mammoth";
import DOMPurify from "dompurify";
import {
  readSpreadsheet,
  type SpreadsheetData,
} from "../services/files";
import { embedDocument } from "../services/memory";
import { isTauri } from "../services/credentials";
import { listGDriveFiles, downloadGDriveFile, type GDriveFile } from "../services/gdrive";
import { extractTextFromFile } from "../services/extractor";
import { FeatureHelpModal } from "./FeatureHelpModal";

type FileType = "spreadsheet" | "image" | "pdf" | "docx" | null;

export function FileViewer() {
  const [data, setData] = useState<SpreadsheetData | null>(null);
  const [fileType, setFileType] = useState<FileType>(null);
  const [docxHtml, setDocxHtml] = useState<string>("");
  
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filePath, setFilePath] = useState("");

  const [isExtracting, setIsExtracting] = useState(false);
  const [extractStatus, setExtractStatus] = useState("");
  const [extractProgress, setExtractProgress] = useState(0);

  const [isGDriveModalOpen, setIsGDriveModalOpen] = useState(false);
  const [gdriveFiles, setGDriveFiles] = useState<GDriveFile[]>([]);
  const [isGDriveLoading, setIsGDriveLoading] = useState(false);
  const [gdriveSearch, setGDriveSearch] = useState("");

  const [indexedDirs, setIndexedDirs] = useState<any[]>([]);
  const [isIndexing, setIsIndexing] = useState(false);
  const [indexProgressMsg, setIndexProgressMsg] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);

  const loadIndexedDirs = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const dirs: any = await invoke("list_indexed_directories");
      setIndexedDirs(dirs);
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    loadIndexedDirs();

    // Listen to indexer progress
    let unlisten: (() => void) | undefined;
    if (isTauri()) {
        import("@tauri-apps/api/event").then(({ listen }) => {
            listen<string>("indexer-progress", (e) => {
                setIndexProgressMsg(e.payload);
            }).then(un => unlisten = un);
        });
    }
    return () => { if (unlisten) unlisten(); };
  }, [loadIndexedDirs]);

  const handleAddWorkspaceFolder = async () => {
    if (!isTauri()) return;
    try {
      const selected = await open({
        multiple: false,
        directory: true,
      });
      if (selected && typeof selected === 'string') {
        setIsIndexing(true);
        setIndexProgressMsg("Starting indexing...");
        await invoke("index_local_directory", { path: selected });
        setIsIndexing(false);
        loadIndexedDirs();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setIsIndexing(false);
    }
  };

  const handleRemoveWorkspaceFolder = async (path: string) => {
    if (!isTauri()) return;
    try {
      await invoke("remove_indexed_directory", { path });
      loadIndexedDirs();
    } catch (e) {
      console.error(e);
    }
  };

  const handleOpen = useCallback(async (path?: string) => {
    const targetPath = path || filePath;
    if (!targetPath.trim()) return;

    setIsLoading(true);
    setError(null);
    try {
      const ext = targetPath.split(".").pop()?.toLowerCase() || "";
      
      if (["csv", "xlsx"].includes(ext)) {
        setFileType("spreadsheet");
        const result = await readSpreadsheet(targetPath);
        setData(result);
        setDocxHtml("");
      } else if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) {
        setFileType("image");
        setData(null);
        setDocxHtml("");
      } else if (ext === "pdf") {
        setFileType("pdf");
        setData(null);
        setDocxHtml("");
      } else if (ext === "docx") {
        setFileType("docx");
        setData(null);
        if (!isTauri()) throw new Error("Cannot parse local docx in browser mode.");
        const fileData = await readFile(targetPath);
        const result = await mammoth.convertToHtml({ arrayBuffer: fileData.buffer });
        const cleanHtml = DOMPurify.sanitize(result.value);
        setDocxHtml(cleanHtml);
      } else {
        throw new Error(`Unsupported file type: .${ext}`);
      }
      setFilePath(targetPath);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setData(null);
      setFileType(null);
    } finally {
      setIsLoading(false);
    }
  }, [filePath]);

  const handleBrowse = useCallback(async () => {
    if (!isTauri()) {
      setError("File browser requires Tauri desktop app.");
      return;
    }
    
    try {
      const selected = await open({
        multiple: false,
        filters: [{
          name: "All Supported",
          extensions: ["csv", "xlsx", "png", "jpg", "jpeg", "webp", "gif", "pdf", "docx"]
        }]
      });
      
      if (selected && typeof selected === 'string') {
        handleOpen(selected);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [handleOpen]);

  const loadGDriveFiles = async (query?: string) => {
    setIsGDriveLoading(true);
    setError(null);
    try {
      const files = await listGDriveFiles(query);
      setGDriveFiles(files);
    } catch (e) {
      setError(`Failed to fetch Google Drive files: ${e}`);
    } finally {
      setIsGDriveLoading(false);
    }
  };

  const handleOpenGDriveModal = async () => {
    setIsGDriveModalOpen(true);
    setGDriveSearch("");
    await loadGDriveFiles();
  };

  const handleSearchGDrive = () => {
    loadGDriveFiles(gdriveSearch);
  };

  const handleSelectGDriveFile = async (file: GDriveFile) => {
    setIsGDriveModalOpen(false);
    setIsLoading(true);
    setError(null);
    try {
      const localPath = await downloadGDriveFile(file);
      await handleOpen(localPath);
    } catch (e) {
      setError(`Failed to download from Google Drive: ${e}`);
      setIsLoading(false);
    }
  };

  const handleClose = useCallback(() => {
    setData(null);
    setFileType(null);
    setDocxHtml("");
    setFilePath("");
    setError(null);
    setIsExtracting(false);
  }, []);

  const handleAddToMemory = async () => {
    if (!filePath || !fileType) return;
    
    setIsExtracting(true);
    setExtractStatus("Initializing Extractor...");
    setExtractProgress(0);

    try {
      let rawText = "";

      if (fileType === "spreadsheet" && data) {
        setExtractStatus("Formatting Table Data...");
        rawText = `Spreadsheet: ${data.file_name}\n`;
        rawText += data.headers.join(", ") + "\n";
        for (const row of data.rows) {
          rawText += row.join(", ") + "\n";
        }
        setExtractProgress(100);
      } else {
        rawText = await extractTextFromFile(filePath, (status, progress) => {
          setExtractStatus(status);
          setExtractProgress(progress);
        });
      }

      setExtractStatus("Saving to Vector Database...");
      await embedDocument(filePath, fileType, rawText);
      
      setExtractStatus("Auto-tagging Entities...");
      invoke("auto_tag_content", {
        sourceId: filePath,
        sourceType: "file",
        content: rawText
      }).catch(err => console.error("Auto-tag failed:", err));
      
      setExtractStatus("Successfully added to AI Memory!");
      setTimeout(() => {
        setIsExtracting(false);
      }, 3000);

    } catch (e) {
      console.error(e);
      setExtractStatus("Failed to extract text.");
      setTimeout(() => {
        setIsExtracting(false);
      }, 3000);
    }
  };

  const renderContent = () => {
    if (fileType === "spreadsheet" && data) {
      return (
        <div className="flex-1 overflow-auto">
          <table className="w-full border-collapse min-w-max">
            <thead className="sticky top-0 z-10">
              <tr className="bg-cream-dark dark:bg-charcoal-light">
                <th className="font-mono text-[10px] tracking-wider uppercase text-charcoal/25 dark:text-cream/25 text-right px-3 py-2.5 border-b border-r border-charcoal/10 dark:border-cream/10 w-12">
                  #
                </th>
                {data.headers.map((header, i) => (
                  <th key={i} className="font-mono text-[10px] tracking-wider uppercase text-charcoal/60 dark:text-cream/60 text-left px-4 py-2.5 border-b border-r border-charcoal/10 dark:border-cream/10 font-semibold whitespace-nowrap">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row, rowIdx) => (
                <tr key={rowIdx} className="hover:bg-charcoal/3 dark:hover:bg-cream/3 transition-colors">
                  <td className="font-mono text-[10px] text-charcoal/20 dark:text-cream/20 text-right px-3 py-2 border-b border-r border-charcoal/5 dark:border-cream/5">
                    {rowIdx + 1}
                  </td>
                  {row.map((cell, colIdx) => (
                    <td key={colIdx} className="font-serif text-sm text-charcoal/80 dark:text-cream/80 px-4 py-2 border-b border-r border-charcoal/5 dark:border-cream/5 whitespace-nowrap">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (fileType === "image") {
      return (
        <div className="flex-1 overflow-auto flex items-center justify-center p-8 bg-charcoal/5 dark:bg-cream/5">
          <img 
            src={convertFileSrc(filePath)} 
            alt="Viewed image" 
            className="max-w-full max-h-full object-contain shadow-lg"
          />
        </div>
      );
    }

    if (fileType === "pdf") {
      return (
        <div className="flex-1 w-full h-full">
          <iframe 
            src={convertFileSrc(filePath)} 
            className="w-full h-full border-none"
            title="PDF Viewer"
          />
        </div>
      );
    }

    if (fileType === "docx") {
      return (
        <div className="flex-1 overflow-auto p-12 flex justify-center bg-cream dark:bg-charcoal-deep">
          <div 
            className="prose dark:prose-invert prose-serif max-w-3xl w-full text-charcoal/90 dark:text-cream/90"
            dangerouslySetInnerHTML={{ __html: docxHtml }}
          />
        </div>
      );
    }

    return null;
  };

  if (fileType) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* File header */}
        <div className="flex-shrink-0 flex items-center justify-between px-6 py-3 border-b border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid">
          <div className="flex items-center gap-4">
            <span className="font-mono text-xs tracking-widest text-charcoal/60 dark:text-cream/60">
              {fileType === "spreadsheet" ? "XLS" : fileType === "image" ? "IMG" : fileType === "pdf" ? "PDF" : "DOC"}
            </span>
            <span className="font-mono text-xs font-medium text-charcoal/80 dark:text-cream/80">
              {filePath.split(/[/\\]/).pop()}
            </span>
          </div>
          <div className="flex items-center gap-4">
            {isExtracting ? (
               <div className="flex items-center gap-3 w-64 mr-4">
                 <div className="flex-1 bg-charcoal/20 dark:bg-cream/20 h-1 rounded-full overflow-hidden">
                    <div 
                      className="bg-accent h-full transition-all duration-300" 
                      style={{ width: `${Math.max(5, extractProgress)}%` }} 
                    />
                 </div>
                 <span className="font-mono text-[10px] text-accent whitespace-nowrap min-w-[120px] text-right">
                    {extractStatus}
                 </span>
               </div>
            ) : (
               <button
                 type="button"
                 onClick={handleAddToMemory}
                 className="font-mono text-[10px] tracking-widest uppercase bg-accent/10 text-accent px-3 py-1.5 hover:bg-accent hover:text-cream transition-colors cursor-pointer"
               >
                 + Add to AI Memory
               </button>
            )}

            <button
              type="button"
              onClick={handleClose}
              className="font-mono text-xs text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream transition-colors cursor-pointer"
            >
              X CLOSE
            </button>
          </div>
        </div>

        {/* Content */}
        {renderContent()}
      </div>
    );
  }

  // Empty state — file opener
  return (
    <div className="h-full flex flex-col items-center justify-center text-center p-8 relative">
      <div className="flex items-center gap-3 mb-6 relative w-full justify-center">
        <div className="w-8 h-px bg-charcoal/15 dark:bg-cream/15" />
        <span className="font-mono text-[10px] text-charcoal/20 dark:text-cream/20">[SEARCH]</span>
        <div className="w-8 h-px bg-charcoal/15 dark:bg-cream/15" />
        <button onClick={() => setHelpOpen(true)} className="absolute right-0 w-6 h-6 flex items-center justify-center rounded-full border border-charcoal/20 dark:border-cream/20 hover:text-accent hover:border-accent transition-colors font-mono text-xs cursor-pointer" title="Files Guide">?</button>
      </div>

      <p className="font-serif text-lg text-charcoal/40 dark:text-cream/40 mb-2">
        No file open
      </p>
      <p className="font-mono text-[10px] text-charcoal/25 dark:text-cream/25 tracking-wider mb-8 max-w-xs">
        Open a file to view its contents.
        {!isTauri() && " (Requires Tauri desktop app)"}
      </p>

      {/* File Browser & Workspaces */}
      <div className="w-full max-w-md space-y-3">
          {/* Indexed Workspaces Section */}
          <div className="bg-charcoal/5 dark:bg-cream/5 border border-charcoal/10 dark:border-cream/10 p-4 mb-6">
            <h3 className="font-mono text-[10px] tracking-widest uppercase text-charcoal/50 dark:text-cream/50 mb-3 text-left">Indexed Workspaces (Local RAG)</h3>
            
            {indexedDirs.length === 0 ? (
                <p className="font-mono text-xs text-charcoal/30 dark:text-cream/30 text-left italic mb-3">No folders indexed yet.</p>
            ) : (
                <div className="space-y-2 mb-4">
                    {indexedDirs.map(d => (
                        <div key={d.path} className="flex items-center justify-between bg-charcoal/5 dark:bg-cream/5 px-3 py-2 border border-charcoal/10 dark:border-cream/10">
                            <span className="font-mono text-xs text-charcoal/80 dark:text-cream/80 truncate pr-4" title={d.path}>{d.path}</span>
                            <button onClick={() => handleRemoveWorkspaceFolder(d.path)} className="text-charcoal/40 dark:text-cream/40 hover:text-red-500 font-mono text-xs">X</button>
                        </div>
                    ))}
                </div>
            )}
            
            <button
                type="button"
                onClick={handleAddWorkspaceFolder}
                disabled={isLoading || isIndexing}
                className="w-full font-mono text-xs tracking-widest uppercase border border-accent text-accent px-6 py-3 hover:bg-accent/10 transition-colors cursor-pointer"
            >
                {isIndexing ? "INDEXING..." : "+ ADD FOLDER TO WORKSPACE"}
            </button>
            {isIndexing && (
                <p className="font-mono text-[10px] text-accent mt-2 animate-pulse">{indexProgressMsg}</p>
            )}
          </div>

          <div className="flex gap-3">
              <button
                type="button"
                onClick={handleBrowse}
                disabled={isLoading}
                className="
                  flex-1
                  font-mono text-xs tracking-widest uppercase
                  bg-charcoal dark:bg-cream
                  text-cream dark:text-charcoal
                  px-6 py-3
                  hover:bg-charcoal/80 dark:hover:bg-cream/80
                  disabled:opacity-40
                  transition-colors cursor-pointer
                "
              >
                {isLoading ? "LOADING..." : "LOCAL FILES"}
              </button>
          
          <button
            type="button"
            onClick={handleOpenGDriveModal}
            disabled={isLoading}
            className="
              flex-1
              font-mono text-xs tracking-widest uppercase
              border border-charcoal/20 dark:border-cream/20
              text-charcoal dark:text-cream
              px-6 py-3
              hover:bg-charcoal/5 dark:hover:bg-cream/5
              disabled:opacity-40
              transition-colors cursor-pointer
            "
          >
            GOOGLE DRIVE
          </button>
          </div>

        {error && (
          <div className="border border-red-400/30 bg-red-400/5 px-3 py-2 text-left">
            <p className="font-mono text-[10px] text-red-500 dark:text-red-400">
              {error}
            </p>
          </div>
        )}

        <p className="font-mono text-[10px] text-charcoal/20 dark:text-cream/20 leading-relaxed mt-4">
          Supported Formats:<br/>
          <span className="text-charcoal/40 dark:text-cream/40">.csv, .xlsx, .pdf, .docx, .png, .jpg, .webp</span>
        </p>
      </div>

      {/* Google Drive Modal */}
      {isGDriveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/80 dark:bg-black/80">
          <div className="bg-cream dark:bg-charcoal-deep border border-charcoal/10 dark:border-cream/10 w-full max-w-2xl max-h-[80vh] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-charcoal/10 dark:border-cream/10 bg-cream-dark dark:bg-charcoal-mid">
              <h3 className="font-serif text-lg text-charcoal dark:text-cream">Google Drive</h3>
              <button 
                onClick={() => setIsGDriveModalOpen(false)}
                className="font-mono text-sm text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream"
              >
                X
              </button>
            </div>
            {/* Search Input */}
            <div className="px-4 py-3 border-b border-charcoal/10 dark:border-cream/10 flex gap-2">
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
                      onClick={() => handleSelectGDriveFile(f)}
                      className="w-full flex items-center gap-3 px-4 py-3 hover:bg-charcoal/5 dark:hover:bg-cream/5 text-left border border-transparent hover:border-charcoal/10 dark:hover:border-cream/10 transition-colors"
                    >
                      <span className="text-xl opacity-60 group-hover:opacity-100 transition-opacity">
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
        </div>
      )}
    </div>
  );
}
