// src/languageDetector.js
import { pipeline } from "https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2";

export class LanguageDetector {
  constructor() {
    this.ready = false;
    this.whisper = null;
  }

  async load(onProgress) {
    if (this.ready) return;

    console.log("[Whisper] Loading model (whisper-small)…");

    this.whisper = await pipeline(
      "automatic-speech-recognition",
      "Xenova/whisper-medium",
      {
        progress_callback: (p) => {
          // p.progress may be undefined during non-progress events
          if (p?.progress !== undefined) {
            const pct = Math.round(p.progress);
            console.log(`[Whisper] Load progress: ${pct}%`);
            if (onProgress) onProgress({ progress: pct });
          } else {
            console.log("[Whisper] Load event:", p.status);
          }
        },
      }
    );

    this.ready = true;
    console.log("[Whisper] Model loaded successfully.");
  }

  normalize(samples) {
    let max = 0;

    for (let i = 0; i < samples.length; i++) {
      const v = Math.abs(samples[i]);
      if (v > max) max = v;
    }

    if (max === 0) {
      console.warn("[Whisper] PCM appears silent.");
      return samples;
    }

    console.log("[Whisper] Normalizing PCM with max value:", max);
    return samples.map((v) => v / max);
  }

  async detect(samples, sr = 16000) {
    if (!this.ready) throw new Error("Whisper model not loaded");

    // SAFE logging version (no Math.min(...big array))
    let min = +Infinity;
    let max = -Infinity;
    let meanSum = 0;

    for (let i = 0; i < samples.length; i++) {
      const v = samples[i];
      if (v < min) min = v;
      if (v > max) max = v;
      meanSum += v;
    }

    console.log("===== LANGUAGE DETECTOR DEBUG =====");
    console.log("Length:", samples.length);
    console.log("Min:", min);
    console.log("Max:", max);
    console.log("Mean:", meanSum / samples.length);
    console.log("Sample Rate:", sr);
    console.log("===================================");

    const normalized = this.normalize(samples);

    console.log("[Whisper] Running inference…");

    let result;
    try {
     result = await this.whisper(
       {
         audio: normalized,
         sampling_rate: sr,
       },
       {
         chunk_length_s: 45,
         stride_length_s: 15,
         return_timestamps: false,
         return_language: true, // ← important
       }
     );
     console.log("[Whisper] Raw model output:", result);

    } catch (err) {
      console.error("[Whisper] ERROR during inference:", err);
      throw err;
    }

    console.log("[Whisper] Raw model output:", result);

    if (!result || !result.language) {
      console.warn("[Whisper] Could not determine language.");
      return "unknown";
    }

    console.log("[Whisper] DETECTED LANGUAGE:", result.language);
    return result.language;
  }
}
