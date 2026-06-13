/**
 * files.ts — TypeScript service for local file system operations.
 *
 * Wraps Tauri invoke commands for spreadsheet read/write and directory listing.
 */

// ── Types ────────────────────────────────────────────────────────────

export interface SpreadsheetData {
  headers: string[];
  rows: string[][];
  total_rows: number;
  total_cols: number;
  file_name: string;
}

export interface FileInfo {
  name: string;
  path: string;
  extension: string;
  size_bytes: number;
  is_directory: boolean;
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

// ── API ──────────────────────────────────────────────────────────────

/** Read a spreadsheet file (auto-detect CSV or XLSX from path). */
export async function readSpreadsheet(path: string): Promise<SpreadsheetData> {
  const ext = path.split(".").pop()?.toLowerCase();
  if (ext === "xlsx" || ext === "xls") {
    return invoke("read_xlsx", { path });
  }
  return invoke("read_csv", { path });
}

/** Write data to a spreadsheet file (auto-detect format from path). */
export async function writeSpreadsheet(
  path: string,
  data: SpreadsheetData,
): Promise<void> {
  const ext = path.split(".").pop()?.toLowerCase();
  if (ext === "xlsx") {
    return invoke("write_xlsx", { path, data });
  }
  return invoke("write_csv", { path, data });
}

/** Read a CSV file. */
export async function readCsv(path: string): Promise<SpreadsheetData> {
  return invoke("read_csv", { path });
}

/** Write a CSV file. */
export async function writeCsv(path: string, data: SpreadsheetData): Promise<void> {
  return invoke("write_csv", { path, data });
}

/** Read an XLSX file. */
export async function readXlsx(path: string): Promise<SpreadsheetData> {
  return invoke("read_xlsx", { path });
}

/** Write an XLSX file. */
export async function writeXlsx(path: string, data: SpreadsheetData): Promise<void> {
  return invoke("write_xlsx", { path, data });
}

/** List files in a directory, optionally filtered by extension. */
export async function listFiles(
  dir: string,
  extensions?: string[],
): Promise<FileInfo[]> {
  if (!isTauri()) return [];
  return invoke("list_files", { dir, extensions });
}
