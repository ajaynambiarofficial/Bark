import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";

type WorkerRequest = { audio: Float32Array };
type WorkerResponse =
  | { type: "progress"; message: string }
  | { type: "done"; transcript: string }
  | { type: "error"; message: string };

let transcriber: AutomaticSpeechRecognitionPipeline | null = null;
env.useBrowserCache = true;
env.backends.onnx.wasm!.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/";

function send(message: WorkerResponse) {
  self.postMessage(message);
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  try {
    if (!transcriber) {
      send({ type: "progress", message: "Loading Whisper Small. First use downloads about 300 MB…" });
      let lastReportedProgress = -1;
      transcriber = await pipeline("automatic-speech-recognition", "onnx-community/whisper-small", {
        dtype: "q4",
        progress_callback: (progress) => {
          if (progress.status === "progress" && typeof progress.progress === "number") {
            const percentage = Math.round(progress.progress);
            if (percentage !== lastReportedProgress) {
              lastReportedProgress = percentage;
              send({ type: "progress", message: `Loading Whisper Small… ${percentage}%` });
            }
          }
        },
      }) as AutomaticSpeechRecognitionPipeline;
    }

    send({ type: "progress", message: "Transcribing on this device…" });
    const result = await transcriber(event.data.audio, { chunk_length_s: 30, stride_length_s: 5 });
    const transcript = typeof result === "string" ? result : "text" in result ? result.text : "";
    if (!transcript.trim()) throw new Error("No speech was detected in this audio.");
    send({ type: "done", transcript: transcript.trim() });
  } catch (error) {
    send({ type: "error", message: error instanceof Error ? error.message : "Local transcription failed. Try another audio file." });
  }
};
