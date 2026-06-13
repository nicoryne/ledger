import * as mammoth from "mammoth";
import { readFile } from "@tauri-apps/plugin-fs";
import { convertFileSrc } from "@tauri-apps/api/core";
import * as pdfjsLib from "pdfjs-dist";
import { createWorker } from "tesseract.js";

// Initialize pdfjs worker (use unpkg CDN for simplicity in Vite)
pdfjsLib.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

export type ExtractionProgress = (status: string, progress: number) => void;

export async function extractTextFromFile(
  path: string, 
  onProgress?: ExtractionProgress
): Promise<string> {
   const ext = path.split('.').pop()?.toLowerCase() || '';

   if (ext === 'docx') {
     onProgress?.('Parsing DOCX...', 0);
     const fileData = await readFile(path);
     const result = await mammoth.extractRawText({ arrayBuffer: fileData.buffer });
     onProgress?.('Done', 100);
     return result.value.trim();
   }

   if (ext === 'pdf') {
     onProgress?.('Loading PDF...', 0);
     const fileData = await readFile(path);
     const pdf = await pdfjsLib.getDocument(fileData.buffer).promise;
     
     let fullText = '';
     let hasTextLayers = false;
     
     for (let i = 1; i <= pdf.numPages; i++) {
        onProgress?.(`Extracting Text Layer (Page ${i}/${pdf.numPages})`, (i / pdf.numPages) * 50);
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        
        if (textContent.items.length > 0) {
            hasTextLayers = true;
            // @ts-ignore
            const pageText = textContent.items.map(item => item.str).join(' ');
            fullText += pageText + '\n\n';
        }
     }
     
     // If the PDF had no text layers, it's likely a scan. Fallback to OCR.
     if (!hasTextLayers) {
         onProgress?.('No text found. Spinning up OCR...', 50);
         fullText = '';
         
         const worker = await createWorker('eng', 1, {
            logger: m => {
                if (m.status === 'recognizing text') {
                   onProgress?.(`OCR Scanning...`, 50 + (m.progress * 50));
                }
            }
         });
         
         for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const viewport = page.getViewport({ scale: 2.0 });
            
            // Render page to a canvas
            const canvas = document.createElement('canvas');
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            const ctx = canvas.getContext('2d');
            if (!ctx) continue;
            
            await page.render({
                canvasContext: ctx,
                viewport: viewport
            } as any).promise;
            
            const dataUrl = canvas.toDataURL('image/png');
            const { data: { text } } = await worker.recognize(dataUrl);
            fullText += text + '\n\n';
         }
         await worker.terminate();
     }
     
     onProgress?.('Done', 100);
     return fullText.trim();
   }

   if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
       onProgress?.('Starting OCR Engine...', 0);
       const assetUrl = convertFileSrc(path);
       
       const worker = await createWorker('eng', 1, {
            logger: m => {
                if (m.status === 'recognizing text') {
                   onProgress?.(`OCR Scanning...`, Math.round(m.progress * 100));
                }
            }
       });
       const { data: { text } } = await worker.recognize(assetUrl);
       await worker.terminate();
       onProgress?.('Done', 100);
       return text.trim();
   }
   
   throw new Error(`Extraction for .${ext} is not supported.`);
}
