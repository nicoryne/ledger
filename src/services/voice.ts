export type WhisperStatus = "uninitialized" | "loading" | "ready" | "transcribing" | "error";

export interface WhisperProgress {
  file: string;
  loaded: number;
  progress: number;
  total: number;
  name: string;
  status: string;
}

type MessageCallback = (status: WhisperStatus, data?: any) => void;

class WhisperService {
  private worker: Worker | null = null;
  private onMessageCb: MessageCallback | null = null;
  public currentStatus: WhisperStatus = "uninitialized";

  constructor() {
    if (typeof window !== "undefined") {
      this.worker = new Worker(new URL("../workers/whisper.worker.ts", import.meta.url), {
        type: "module",
      });
      
      this.worker.addEventListener("message", (e) => {
        const { status, text, data, error } = e.data;
        
        switch (status) {
          case "loading":
          case "progress":
            this.currentStatus = "loading";
            this.onMessageCb?.("loading", data);
            break;
          case "ready":
            this.currentStatus = "ready";
            this.onMessageCb?.("ready");
            break;
          case "transcribing":
            this.currentStatus = "transcribing";
            this.onMessageCb?.("transcribing");
            break;
          case "complete":
            this.currentStatus = "ready";
            this.onMessageCb?.("ready", { text, isPartial: e.data.isPartial });
            break;
          case "error":
            this.currentStatus = "error";
            this.onMessageCb?.("error", error);
            console.error("Whisper worker error:", error);
            break;
        }
      });
    }
  }

  setCallback(cb: MessageCallback) {
    this.onMessageCb = cb;
  }

  loadModel() {
    if (this.currentStatus === "uninitialized" || this.currentStatus === "error") {
      this.worker?.postMessage({ type: "load" });
    }
  }

  async transcribe(audioBlob: Blob, isPartial: boolean = false) {
    if (this.currentStatus !== "ready" && this.currentStatus !== "transcribing") {
      console.warn("Whisper model not ready yet.");
      return;
    }
    
    // Skip partial updates if the worker is already busy to prevent queue buildup
    if (isPartial && this.currentStatus === "transcribing") {
      return;
    }
    
    try {
      this.currentStatus = "transcribing";
      const float32Data = await this.decodeAudio(audioBlob);
      this.worker?.postMessage({ type: "transcribe", audio: float32Data, isPartial });
    } catch (e) {
      console.error("Failed to decode audio:", e);
      this.onMessageCb?.("error", "Failed to process audio format.");
      this.currentStatus = "ready";
    }
  }

  /**
   * Decodes an audio blob into a raw Float32Array at 16000 Hz, 
   * which is the exact format whisper models require.
   */
  private async decodeAudio(blob: Blob): Promise<Float32Array> {
    const arrayBuffer = await blob.arrayBuffer();
    
    // Create an offline context at precisely 16kHz
    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
      sampleRate: 16000,
    });
    
    // Decode will automatically resample to the context's sample rate
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
    
    // Return mono (channel 0)
    return audioBuffer.getChannelData(0);
  }
}

export const whisperService = new WhisperService();
