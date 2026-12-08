// Audio utilities for TTS playback, 16kHz PCM mic encoding, and 24kHz gapless Live playback.

const clientAudioUrlCache = new Map<string, string>();
const MAX_CLIENT_AUDIO_CACHE = 120;
let activeHtmlAudio: HTMLAudioElement | null = null;

export function stopSpeakingAudio() {
  if (activeHtmlAudio) {
    activeHtmlAudio.pause();
    activeHtmlAudio.currentTime = 0;
    activeHtmlAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export async function playTargetText(
  text: string,
  options?: { lang?: "en" | "it"; voiceName?: string; style?: string }
): Promise<{ usedFallback: boolean; error?: string }> {
  const clean = text.trim();
  if (!clean) return { usedFallback: false };

  stopSpeakingAudio();

  const lang = options?.lang === "it" ? "it" : "en";
  const voiceName = options?.voiceName || "Kore";
  const style =
    options?.style ||
    (lang === "it"
      ? "Clear, natural Italian teacher pronunciation"
      : "Clear, natural English teacher pronunciation");
  const cacheKey = `${lang}::${voiceName}::${style}::${clean}`;

  const playUrl = (url: string) =>
    new Promise<void>((resolve, reject) => {
      const audio = new Audio(url);
      activeHtmlAudio = audio;
      audio.onended = () => {
        if (activeHtmlAudio === audio) activeHtmlAudio = null;
        resolve();
      };
      audio.onerror = () => {
        if (activeHtmlAudio === audio) activeHtmlAudio = null;
        reject(new Error("Audio playback error"));
      };
      audio.play().catch(reject);
    });

  try {
    const cachedUrl = clientAudioUrlCache.get(cacheKey);
    if (cachedUrl) {
      try {
        await playUrl(cachedUrl);
        return { usedFallback: false };
      } catch {
        URL.revokeObjectURL(cachedUrl);
        clientAudioUrlCache.delete(cacheKey);
      }
    }

    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: clean, lang, voiceName, style }),
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      throw new Error(payload.error || `HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      audioBase64?: string;
      mimeType?: string;
      useBrowserFallback?: boolean;
    };
    if (data.useBrowserFallback || !data.audioBase64) {
      return await speakWithBrowser(clean, lang);
    }

    const binary = atob(data.audioBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: data.mimeType || "audio/wav" });
    const url = URL.createObjectURL(blob);

    if (clientAudioUrlCache.size >= MAX_CLIENT_AUDIO_CACHE) {
      const oldest = clientAudioUrlCache.entries().next().value;
      if (oldest) {
        URL.revokeObjectURL(oldest[1]);
        clientAudioUrlCache.delete(oldest[0]);
      }
    }
    clientAudioUrlCache.set(cacheKey, url);

    await playUrl(url);
    return { usedFallback: false };
  } catch (err) {
    // Graceful browser Web Speech fallback so learning never stops if offline or rate-limited
    const fallbackResult = await speakWithBrowser(clean, lang);
    if (fallbackResult.usedFallback) {
      return {
        usedFallback: true,
        error: err instanceof Error ? err.message : undefined,
      };
    }
    return {
      usedFallback: false,
      error: err instanceof Error ? err.message : "Lecture audio impossible",
    };
  }
}

async function speakWithBrowser(
  clean: string,
  lang: "en" | "it"
): Promise<{ usedFallback: boolean }> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return { usedFallback: false };
  }
  await new Promise<void>((resolve) => {
    const utter = new SpeechSynthesisUtterance(clean);
    const preferredPrefix = lang === "it" ? "it" : "en";
    utter.lang = lang === "it" ? "it-IT" : "en-US";
    utter.rate = 0.95;
    const voices = window.speechSynthesis.getVoices();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === utter.lang.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(preferredPrefix));
    if (matchedVoice) {
      utter.voice = matchedVoice;
    }
    utter.onend = () => resolve();
    utter.onerror = () => resolve();
    window.speechSynthesis.speak(utter);
  });
  return { usedFallback: true };
}

export function resampleFloat32(
  input: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (fromRate === toRate || input.length === 0) return input;
  const ratio = fromRate / toRate;
  const outputLen = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLen);
  for (let i = 0; i < outputLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    output[i] = s0 + (s1 - s0) * frac;
  }
  return output;
}

export function float32ToPcm16Base64(float32: Float32Array): string {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export class PcmPlayer24k {
  private ctx: AudioContext | null = null;
  private nextStartTime = 0;
  private sources: Set<AudioBufferSourceNode> = new Set();

  private ensureContext() {
    if (!this.ctx || this.ctx.state === "closed") {
      try {
        this.ctx = new AudioContext({ sampleRate: 24000 });
      } catch {
        this.ctx = new AudioContext();
      }
      this.nextStartTime = this.ctx.currentTime;
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  async warmup() {
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => undefined);
    }
  }

  playBase64Chunk(base64Pcm: string) {
    const ctx = this.ensureContext();
    const binary = atob(base64Pcm);
    const byteLen = binary.length;
    const bytes = new Uint8Array(byteLen);
    for (let i = 0; i < byteLen; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const sampleCount = Math.floor(byteLen / 2);
    if (sampleCount === 0) return;

    const pcm16 = new Int16Array(bytes.buffer, 0, sampleCount);
    const float32 = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      float32[i] = pcm16[i] / 32768;
    }

    const buffer = ctx.createBuffer(1, sampleCount, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    if (this.nextStartTime < now) {
      this.nextStartTime = now + 0.02;
    }
    source.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;

    this.sources.add(source);
    source.onended = () => {
      this.sources.delete(source);
    };
  }

  interrupt() {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // Ignore already stopped source
      }
    }
    this.sources.clear();
    if (this.ctx) {
      this.nextStartTime = this.ctx.currentTime;
    }
  }

  close() {
    this.interrupt();
    if (this.ctx && this.ctx.state !== "closed") {
      void this.ctx.close();
    }
    this.ctx = null;
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Erreur de lecture audio"));
    reader.readAsDataURL(blob);
  });
}
