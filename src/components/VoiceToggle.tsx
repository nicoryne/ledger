import { useState, useCallback, useRef, useEffect } from "react";
import { whisperService, type WhisperStatus } from "../services/voice";

/**
 * VoiceToggle — Monospace mic toggle with Web Audio API recording.
 *
 * When active, records audio using MediaRecorder and produces a WAV blob
 * that is transcribed entirely offline via Transformers.js Whisper-tiny model.
 */

interface VoiceToggleProps {
  onTranscriptionComplete?: (text: string, isPartial: boolean) => void;
}

export function VoiceToggle({ onTranscriptionComplete }: VoiceToggleProps = {}) {
  const [isListening, setIsListening] = useState(false);
  const [status, setStatus] = useState<WhisperStatus>("uninitialized");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    whisperService.setCallback((newStatus, data) => {
      setStatus(newStatus);
      if (newStatus === "loading" && data?.progress) {
        setProgress(data.progress);
      }
      if (newStatus === "ready" && data && typeof data.text === "string") {
        onTranscriptionComplete?.(data.text, data.isPartial);
      }
      if (newStatus === "error") {
        setError(data);
      }
    });
    whisperService.loadModel();
  }, [onTranscriptionComplete]);

  const startRecording = useCallback(async () => {
    try {
      if (status === "error") {
        whisperService.loadModel();
        return;
      }
      
      setError(null);
      
      const preferredDeviceId = localStorage.getItem("preferred_microphone");
      const audioConstraint = preferredDeviceId && preferredDeviceId !== "default"
        ? { deviceId: { exact: preferredDeviceId } }
        : true;
        
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint });
      streamRef.current = stream;

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm",
      });

      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
          
          // Pseudo-streaming: send the cumulative blob
          const blob = new Blob(chunksRef.current, { type: "audio/webm" });
          whisperService.transcribe(blob, true);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        chunksRef.current = [];

        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        if (blob.size > 0) {
          whisperService.transcribe(blob, false);
        }
      };

      mediaRecorderRef.current = mediaRecorder;
      mediaRecorder.start(2000); // chunk every 2 seconds
      setIsListening(true);
    } catch (err: any) {
      console.error("Microphone access denied:", err);
      setError("Mic access denied");
      setIsListening(false);
    }
  }, [status]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
    setIsListening(false);
  }, []);

  const toggle = useCallback(() => {
    if (isListening) {
      stopRecording();
    } else {
      startRecording();
    }
  }, [isListening, startRecording, stopRecording]);

  const isBusy = status === "loading" || (status === "transcribing" && !isListening);

  return (
    <div className="flex items-center justify-center relative">
      {error && (
        <div className="absolute bottom-full right-0 mb-2 w-max px-2 py-1 bg-red-500/10 border border-red-500/20 text-red-500 text-[9px] font-mono rounded shadow-sm">
          {error}
        </div>
      )}
      
      {status === "loading" && (
        <div className="absolute right-full mr-2 text-[9px] font-mono text-accent whitespace-nowrap opacity-70">
          LOADING ENGINE... {Math.round(progress)}%
        </div>
      )}

      <button
        id="voice-toggle"
        type="button"
        onClick={toggle}
        disabled={isBusy}
        aria-label={isListening ? "Stop microphone" : "Start microphone"}
        aria-pressed={isListening}
        title={status === "loading" ? `Loading AI Engine... ${Math.round(progress)}%` : "Dictate (Streaming)"}
        className={`
          p-2 transition-colors duration-150 rounded flex items-center justify-center
          ${isBusy ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}
          ${
            isListening
              ? "text-accent bg-accent/10 animate-pulse"
              : "text-charcoal/40 dark:text-cream/40 hover:text-charcoal dark:hover:text-cream hover:bg-charcoal/5 dark:hover:bg-cream/5"
          }
        `}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"></path>
          <path d="M19 10v2a7 7 0 0 1-14 0v-2"></path>
          <line x1="12" x2="12" y1="19" y2="22"></line>
        </svg>
      </button>
    </div>
  );
}
