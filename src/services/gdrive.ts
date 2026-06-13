import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./credentials";

export interface GDriveFile {
  id: string;
  name: string;
  mimeType: string;
}

export async function listGDriveFiles(searchQuery?: string): Promise<GDriveFile[]> {
  if (!isTauri()) {
    console.warn("Google Drive requires Tauri desktop app.");
    return [];
  }
  return invoke("list_gdrive_files", { searchQuery });
}

export async function downloadGDriveFile(file: GDriveFile): Promise<string> {
  if (!isTauri()) {
    throw new Error("Google Drive requires Tauri desktop app.");
  }
  return invoke("download_gdrive_file", { 
    id: file.id, 
    name: file.name, 
    mimeType: file.mimeType 
  });
}
