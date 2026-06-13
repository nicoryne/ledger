import { pipeline, env, type AutomaticSpeechRecognitionPipeline } from "@xenova/transformers";

// Disable local models since we want it to fetch the remote model once and cache it in the browser
env.allowLocalModels = false;
env.useBrowserCache = true;

let recognizer: AutomaticSpeechRecognitionPipeline | null = null;

// Use whisper-tiny.en for fastest, offline English transcription (~40MB)
const MODEL_ID = "Xenova/whisper-tiny.en";

// Handle messages from the main thread
self.addEventListener("message", async (event) => {
  const { type, audio } = event.data;

  if (type === "load") {
    try {
      if (!recognizer) {
        self.postMessage({ status: "loading" });
        recognizer = await pipeline("automatic-speech-recognition", MODEL_ID, {
          progress_callback: (progress: any) => {
            self.postMessage({ status: "progress", data: progress });
          },
        });
      }
      self.postMessage({ status: "ready" });
    } catch (err: any) {
      self.postMessage({ status: "error", error: err.message });
    }
  }

  if (type === "transcribe") {
    const { audio, isPartial } = event.data;
    try {
      if (!recognizer) {
        throw new Error("Model not loaded yet. Call load first.");
      }
      
      self.postMessage({ status: "transcribing" });

      // Run the model on the Float32Array audio data
      const result: any = await recognizer(audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        language: "english",
        task: "transcribe",
      });

      const text = Array.isArray(result) ? result[0].text : result.text;
      self.postMessage({ status: "complete", text: text.trim(), isPartial });
    } catch (err: any) {
      self.postMessage({ status: "error", error: err.message });
    }
  }
});
