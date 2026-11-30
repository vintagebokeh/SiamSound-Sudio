import "dotenv/config";
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import express from "express";
import multer from "multer";
import { WebSocketServer, WebSocket } from "ws";
import {
  createPartFromUri,
  GoogleGenAI,
  type LiveServerMessage,
  MediaResolution,
  Modality,
  ThinkingLevel,
  Type,
} from "@google/genai";
import {
  addResponseUsage,
  createUsageAccumulator,
  enforceQuotaForUser,
  getLastObservedActiveModels,
  recordUsageToFirestore,
  type UsageAccumulator,
  verifyFirebaseIdToken,
  type VerifiedFirebaseUser,
} from "./server-firebase.ts";
import type { ActiveModelRouting } from "./src/utils/modelCatalog.ts";

const execFileAsync = promisify(execFile);

const APP_VERSION = "2.0.0";
const PORT = Number(process.env.PORT) || 3000;
const CHUNK_SECONDS = 300; // 5-minute chunks stay comfortably within per-request audio/token limits

const app = express();
app.use(express.json({ limit: "25mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "MISSING_API_KEY: GEMINI_API_KEY is not configured. Please add it in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function shouldFallbackToNextModel(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (
    lower.includes("missing_api_key") ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("permission_denied") ||
    msg.includes("403")
  ) {
    return false;
  }
  return (
    msg.includes("NOT_FOUND") ||
    msg.includes("404") ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("500") ||
    msg.includes("INTERNAL") ||
    lower.includes("not found") ||
    lower.includes("not supported") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("try again later") ||
    lower.includes("timeout") ||
    lower.includes("aborted")
  );
}

function isTransientBusyError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("timeout") ||
    lower.includes("aborted")
  );
}

function normalizeAudioMimeType(mimeType: string): string {
  const lower = (mimeType || "").toLowerCase();
  if (lower === "audio/mp3" || lower === "audio/x-mp3") return "audio/mpeg";
  if (lower === "audio/m4a" || lower === "audio/x-m4a") return "audio/mp4";
  return mimeType || "audio/mpeg";
}

function extractResponseText(resp: {
  text?: string;
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string }> };
  }>;
}): { text: string; finishReason?: string } {
  const direct = (resp.text ?? "").trim();
  if (direct) {
    return { text: direct, finishReason: resp.candidates?.[0]?.finishReason };
  }
  const partsText = (resp.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  return {
    text: partsText,
    finishReason: resp.candidates?.[0]?.finishReason,
  };
}

function prioritizeModel(
  preferred: string | undefined,
  defaults: string[]
): string[] {
  const clean = preferred?.trim();
  if (!clean) return defaults;
  return [clean, ...defaults.filter((m) => m !== clean)];
}

function supportsGemini4Thinking(modelName: string): boolean {
  return (
    modelName === "gemini-4-hydrogen" ||
    modelName === "gemini-4-neon" ||
    modelName === "gemini-4-carbon"
  );
}

async function discoverFallbackTextAudioModels(ai: GoogleGenAI): Promise<string[]> {
  try {
    const pager = await ai.models.list({ config: { pageSize: 50 } });
    const discovered: string[] = [];
    for await (const m of pager) {
      const name = (m.name || "").replace(/^models\//, "");
      const actions = m.supportedActions || [];
      if (
        name.includes("gemini") &&
        !name.includes("tts") &&
        !name.includes("image") &&
        !name.includes("embedding") &&
        (actions.length === 0 || actions.includes("generateContent"))
      ) {
        discovered.push(name);
      }
    }
    discovered.sort((a, b) => {
      const score = (n: string) =>
        (n.includes("2.5-flash") ? 4 : n.includes("flash") ? 3 : 1) +
        (n.includes("lite") || n.includes("preview") ? 0 : 1);
      return score(b) - score(a);
    });
    return discovered;
  } catch {
    return [];
  }
}

function formatGeminiError(err: unknown): { status: number; message: string; code: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("UNAUTHENTICATED:")) {
    return { status: 401, code: "UNAUTHENTICATED", message: raw.replace("UNAUTHENTICATED: ", "") };
  }
  if (raw.includes("ACCOUNT_SUSPENDED:")) {
    return { status: 403, code: "ACCOUNT_SUSPENDED", message: raw.replace("ACCOUNT_SUSPENDED: ", "") };
  }
  if (raw.includes("MEMBER_QUOTA_EXCEEDED:")) {
    return { status: 429, code: "MEMBER_QUOTA_EXCEEDED", message: raw.replace("MEMBER_QUOTA_EXCEEDED: ", "") };
  }
  if (raw.includes("SYSTEM_QUOTA_EXCEEDED:")) {
    return { status: 429, code: "SYSTEM_QUOTA_EXCEEDED", message: raw.replace("SYSTEM_QUOTA_EXCEEDED: ", "") };
  }
  if (raw.includes("MISSING_API_KEY")) {
    return { status: 400, code: "MISSING_API_KEY", message: raw };
  }
  if (
    raw.includes("API_KEY_INVALID") ||
    raw.includes("PERMISSION_DENIED") ||
    raw.includes("403")
  ) {
    return {
      status: 403,
      code: "API_KEY_INVALID",
      message:
        "API key invalid or permission denied. Please verify GEMINI_API_KEY in Settings > Secrets.",
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")) {
    return {
      status: 429,
      code: "RESOURCE_EXHAUSTED",
      message:
        "API quota exceeded. Please wait a moment or check your plan in Settings > Secrets.",
    };
  }
  if (
    raw.includes("503") ||
    raw.includes("UNAVAILABLE") ||
    raw.toLowerCase().includes("high demand")
  ) {
    return {
      status: 503,
      code: "MODEL_UNAVAILABLE",
      message:
        "Gemini transcription models are temporarily experiencing high demand. Please retry in a few seconds.",
    };
  }
  if (
    raw.toLowerCase().includes("timeout") ||
    raw.toLowerCase().includes("aborted")
  ) {
    return {
      status: 504,
      code: "MODEL_TIMEOUT",
      message:
        "Gemini model timed out while processing the request. Please retry in a moment.",
    };
  }
  return { status: 500, code: "SERVER_ERROR", message: raw };
}

function parseTimestampToSeconds(ts: string): number {
  const cleaned = ts.replace(/[\[\]]/g, "").trim();
  const parts = cleaned.split(":").map((p) => Number.parseFloat(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function parseRawTranscriptToSegments(
  rawText: string,
  durationSec: number,
  offsetSec = 0
): Array<{
  id: string;
  speaker: string;
  startTime: number;
  endTime: number;
  text: string;
}> {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const segments: Array<{
    id: string;
    speaker: string;
    startTime: number;
    endTime: number;
    text: string;
  }> = [];

  const lineRegex =
    /^(?:\[?(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?)\]?\s*)?(?:([^:\n]{1,32}):\s+)?(.+)$/;

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(lineRegex);
    if (!match) continue;
    const [, ts, speakerRaw, content] = match;
    if (!content?.trim()) continue;
    const startTime = ts ? parseTimestampToSeconds(ts) + offsetSec : -1;
    const speaker = speakerRaw?.trim() || "ผู้พูด 1";
    segments.push({
      id: `seg-${Date.now()}-${Math.round(offsetSec)}-${i}`,
      speaker,
      startTime,
      endTime: startTime,
      text: content.trim(),
    });
  }

  if (segments.length === 0 && rawText.trim()) {
    segments.push({
      id: `seg-${Date.now()}-${Math.round(offsetSec)}-0`,
      speaker: "ผู้พูด 1",
      startTime: offsetSec,
      endTime: offsetSec + Math.max(durationSec, 5),
      text: rawText.trim(),
    });
  }

  const safeDuration = Math.max(durationSec || segments.length * 6, 5);
  const step = safeDuration / Math.max(segments.length, 1);

  for (let i = 0; i < segments.length; i++) {
    if (segments[i].startTime < 0) {
      segments[i].startTime = Math.round(offsetSec + i * step);
    }
    const nextStart =
      i + 1 < segments.length && segments[i + 1].startTime >= 0
        ? segments[i + 1].startTime
        : Math.round(offsetSec + (i + 1) * step);
    segments[i].endTime = Math.max(segments[i].startTime + 1, nextStart);
  }

  return segments;
}

async function ensureYtDlpBinary(): Promise<string> {
  const candidates = ["/usr/local/bin/yt-dlp", "yt-dlp", "/tmp/yt-dlp-bin"];
  for (const candidate of candidates) {
    try {
      await execFileAsync(candidate, ["--version"], { timeout: 5000 });
      return candidate;
    } catch {
      // Try next candidate
    }
  }

  const downloadTarget = "/tmp/yt-dlp-bin";
  const resp = await fetch(
    "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux"
  );
  if (!resp.ok) {
    throw new Error(`Unable to download yt-dlp binary (${resp.status})`);
  }
  const arrayBuffer = await resp.arrayBuffer();
  await fs.writeFile(downloadTarget, Buffer.from(arrayBuffer));
  await fs.chmod(downloadTarget, 0o755);
  return downloadTarget;
}

async function probeMediaDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        filePath,
      ],
      { timeout: 10_000 }
    );
    const val = Number.parseFloat(stdout.trim());
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
  } catch {
    return 0;
  }
}

function validateExternalMediaUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid URL format. Please enter a valid http:// or https:// link.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error("Private or local network URLs are not allowed.");
  }

  return parsed.toString();
}

function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const v = parsed.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) return v;
      const parts = parsed.pathname.split("/").filter(Boolean);
      if (
        (parts[0] === "shorts" || parts[0] === "live" || parts[0] === "embed") &&
        parts[1] &&
        /^[a-zA-Z0-9_-]{6,20}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    // Ignore invalid URL
  }
  return null;
}

async function fetchYouTubeOEmbedTitle(canonicalUrl: string): Promise<string | null> {
  try {
    const resp = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
      { signal: AbortSignal.timeout(8_000) }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as { title?: string };
    return data.title ? String(data.title) : null;
  } catch {
    return null;
  }
}

function buildTranscriptionInstruction(mode: string, languageHint: string): string {
  const promptByMode: Record<string, string> = {
    standard:
      "Transcribe ALL spoken words in this audio accurately verbatim in its spoken language (prioritizing high-precision Thai orthography, tone marks, and mixed English technical terms). Prefix each utterance with a [MM:SS] timestamp.",
    diarize:
      "Transcribe ALL spoken words in this audio accurately in Thai (and any mixed English terms). Identify distinct speakers and format every turn on a new line as: [MM:SS] ผู้พูด 1: <transcript> (incrementing ผู้พูด 2, ผู้พูด 3 when the speaker changes). Preserve natural Thai phrasing and accurate spelling.",
    clean_thai:
      "Transcribe ALL spoken words in this audio into clean, well-punctuated, natural Thai prose (and accurate English terms where spoken). Remove filler stutters while preserving full meaning. Format each paragraph/turn as: [MM:SS] ผู้พูด 1: <transcript>.",
  };

  return `${promptByMode[mode] || promptByMode.diarize} Language preference hint: ${languageHint}.`;
}

async function transcribeYouTubeDirectlyViaGemini(params: {
  ai: GoogleGenAI;
  canonicalUrl: string;
  mode: string;
  languageHint: string;
  preferredModel?: string;
  usageAcc?: UsageAccumulator;
}) {
  const { ai, canonicalUrl, mode, languageHint, preferredModel, usageAcc } = params;
  const instruction = buildTranscriptionInstruction(mode, languageHint);
  const ytModels = prioritizeModel(preferredModel, [
    "gemini-2.5-flash",
    "gemini-4-hydrogen",
    "gemini-2.5-pro",
  ]);

  let rawText = "";
  let lastErr: unknown;

  for (const modelName of ytModels) {
    try {
      const startedAt = Date.now();
      const resp = await ai.models.generateContent({
        model: modelName,
        contents: {
          parts: [
            { fileData: { fileUri: canonicalUrl } },
            { text: instruction },
          ],
        },
        config: {
          abortSignal: AbortSignal.timeout(120_000),
          mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW,
          ...(supportsGemini4Thinking(modelName)
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });
      addResponseUsage(usageAcc, modelName, resp.usageMetadata);
      const extracted = extractResponseText(resp);
      if (extracted.text) {
        rawText = extracted.text;
        console.log(
          `[SiamSound] YouTube native fallback succeeded model=${modelName} ms=${Date.now() - startedAt} chars=${rawText.length}`
        );
        break;
      }
    } catch (err) {
      lastErr = err;
      const errStr = err instanceof Error ? err.message : String(err);
      if (usageAcc && (errStr.includes("429") || errStr.includes("RESOURCE_EXHAUSTED"))) {
        usageAcc.rateLimitHits += 1;
      }
      console.warn(
        `[SiamSound] YouTube native fallback model=${modelName} failed:`,
        errStr.slice(0, 180)
      );
      if (!shouldFallbackToNextModel(err)) {
        throw err;
      }
    }
  }

  if (!rawText) {
    throw lastErr || new Error("YOUTUBE_BOT_BLOCKED");
  }

  const segments = parseRawTranscriptToSegments(rawText, 0, 0);
  const estimatedDuration =
    segments.length > 0 ? Math.max(...segments.map((s) => s.endTime), 5) : 0;
  const detectedLanguages = /[\u0E00-\u0E7F]/.test(rawText)
    ? /[a-zA-Z]{3,}/.test(rawText)
      ? ["Thai", "English"]
      : ["Thai"]
    : ["English"];

  return {
    rawText,
    segments,
    detectedLanguages,
    estimatedDuration,
  };
}

async function transcribeSingleSegmentFile(params: {
  ai: GoogleGenAI;
  mode: string;
  durationSec: number;
  offsetSec: number;
  languageHint: string;
  mimeType: string;
  filePath?: string;
  buffer?: Buffer;
  preferredModel?: string;
  analysisModel?: string;
  usageAcc?: UsageAccumulator;
}) {
  const {
    ai,
    mode,
    durationSec,
    offsetSec,
    languageHint,
    mimeType,
    filePath,
    buffer,
    preferredModel,
    analysisModel,
    usageAcc,
  } = params;

  const normalizedMime = normalizeAudioMimeType(mimeType);
  const instruction = buildTranscriptionInstruction(mode, languageHint);

  let uploadedFileName: string | undefined;
  try {
    let mediaPart;
    const INLINE_LIMIT = 15 * 1024 * 1024;

    if (buffer && buffer.byteLength <= INLINE_LIMIT) {
      mediaPart = {
        inlineData: {
          mimeType: normalizedMime,
          data: buffer.toString("base64"),
        },
      };
    } else if (filePath) {
      const stats = await fs.stat(filePath);
      if (stats.size <= INLINE_LIMIT) {
        const fileBuf = await fs.readFile(filePath);
        mediaPart = {
          inlineData: {
            mimeType: normalizedMime,
            data: fileBuf.toString("base64"),
          },
        };
      } else {
        const uploaded = await ai.files.upload({
          file: filePath,
          config: { mimeType: normalizedMime },
        });
        uploadedFileName = uploaded.name;
        let current = uploaded;
        while (current.state === "PROCESSING") {
          await new Promise((r) => setTimeout(r, 1500));
          if (!current.name) break;
          current = await ai.files.get({ name: current.name });
        }
        if (!current.uri) {
          throw new Error("Uploaded file URI unavailable.");
        }
        mediaPart = createPartFromUri(
          current.uri,
          current.mimeType || normalizedMime
        );
      }
    } else if (buffer) {
      const tmpPath = path.join(os.tmpdir(), `siamsound-buf-${crypto.randomUUID()}.audio`);
      await fs.writeFile(tmpPath, buffer);
      try {
        const uploaded = await ai.files.upload({
          file: tmpPath,
          config: { mimeType: normalizedMime },
        });
        uploadedFileName = uploaded.name;
        if (!uploaded.uri) throw new Error("Uploaded file URI unavailable.");
        mediaPart = createPartFromUri(
          uploaded.uri,
          uploaded.mimeType || normalizedMime
        );
      } finally {
        await fs.rm(tmpPath, { force: true }).catch(() => {});
      }
    } else {
      throw new Error("No audio input provided.");
    }

    const preferredTranscribeModels = prioritizeModel(preferredModel, [
      "gemini-3.5-transcribe",
      "gemini-2.5-flash",
      "gemini-4-hydrogen",
      "gemini-2.5-pro",
    ]);
    let rawText = "";
    let lastFinishReason = "";
    let lastModelErr: unknown;

    const tryModels = async (candidates: string[]) => {
      for (const modelName of candidates) {
        const attempts = modelName === "gemini-2.5-flash" ? 2 : 1;
        const timeoutMs =
          modelName === "gemini-3.5-transcribe"
            ? 28_000
            : modelName === "gemini-4-neon" || modelName === "gemini-2.5-pro"
            ? 60_000
            : 45_000;
        for (let attempt = 0; attempt < attempts; attempt++) {
          const startedAt = Date.now();
          try {
            const resp = await ai.models.generateContent({
              model: modelName,
              contents: {
                parts: [mediaPart, { text: instruction }],
              },
              config: {
                abortSignal: AbortSignal.timeout(timeoutMs),
                ...(supportsGemini4Thinking(modelName)
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
              },
            });
            addResponseUsage(usageAcc, modelName, resp.usageMetadata);
            const extracted = extractResponseText(resp);
            if (extracted.text) {
              rawText = extracted.text;
              console.log(
                `[SiamSound] transcribed offset=${offsetSec}s model=${modelName} ms=${Date.now() - startedAt} chars=${rawText.length}`
              );
              return true;
            }
            if (extracted.finishReason) {
              lastFinishReason = extracted.finishReason;
            }
            console.warn(
              `[SiamSound] empty text model=${modelName} finishReason=${extracted.finishReason || "none"}`
            );
            break;
          } catch (err) {
            lastModelErr = err;
            const errStr = err instanceof Error ? err.message : String(err);
            if (usageAcc && (errStr.includes("429") || errStr.includes("RESOURCE_EXHAUSTED"))) {
              usageAcc.rateLimitHits += 1;
            }
            console.warn(
              `[SiamSound] model=${modelName} failed ms=${Date.now() - startedAt}:`,
              errStr.slice(0, 180)
            );
            if (isTransientBusyError(err) && attempt + 1 < attempts) {
              await new Promise((r) => setTimeout(r, 3000));
              continue;
            }
            if (!shouldFallbackToNextModel(err)) throw err;
            break;
          }
        }
      }
      return false;
    };

    const succeeded = await tryModels(preferredTranscribeModels);
    if (!succeeded) {
      const discovered = await discoverFallbackTextAudioModels(ai);
      const remaining = discovered.filter(
        (m) => !preferredTranscribeModels.includes(m)
      );
      await tryModels(remaining);
    }

    if (!rawText) {
      if (lastModelErr && isTransientBusyError(lastModelErr)) {
        throw lastModelErr;
      }
      if (lastModelErr && !shouldFallbackToNextModel(lastModelErr)) {
        throw lastModelErr;
      }
      throw new Error(
        `EMPTY_TRANSCRIPT: Transcription returned empty text${
          lastFinishReason ? ` (reason: ${lastFinishReason})` : ""
        }. The audio may be silent or unsupported.`
      );
    }

    let segments = parseRawTranscriptToSegments(rawText, durationSec, offsetSec);
    let detectedLanguages = /[\u0E00-\u0E7F]/.test(rawText)
      ? /[a-zA-Z]{3,}/.test(rawText)
        ? ["Thai", "English"]
        : ["Thai"]
      : ["English"];

    const hasTimestamps = /\[\d{1,2}:\d{2}/.test(rawText);
    if (!hasTimestamps && rawText.length > 80) {
      try {
        let structuredResp;
        const segmentModels = prioritizeModel(analysisModel, [
          "gemini-2.5-flash",
          "gemini-4-hydrogen",
        ]);
        for (const modelName of segmentModels) {
          try {
            structuredResp = await ai.models.generateContent({
              model: modelName,
              contents: `Segment the following transcript into logical conversational turns or paragraphs with realistic start/end timestamps spanning 0 to ${Math.max(
                Math.round(durationSec || 30),
                10
              )} seconds, preserving every spoken Thai and English word without altering the wording:\n\n${rawText}`,
              config: {
                abortSignal: AbortSignal.timeout(20_000),
                ...(supportsGemini4Thinking(modelName)
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    detectedLanguages: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    segments: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          speaker: { type: Type.STRING },
                          startTime: { type: Type.NUMBER },
                          endTime: { type: Type.NUMBER },
                          text: { type: Type.STRING },
                        },
                        required: ["speaker", "startTime", "endTime", "text"],
                      },
                    },
                  },
                  required: ["segments", "detectedLanguages"],
                },
              },
            });
            addResponseUsage(usageAcc, modelName, structuredResp.usageMetadata);
            break;
          } catch (err) {
            if (!shouldFallbackToNextModel(err)) throw err;
          }
        }
        const parsed = JSON.parse((structuredResp?.text ?? "{}").trim());
        if (Array.isArray(parsed.segments) && parsed.segments.length > 0) {
          segments = parsed.segments.map(
            (
              s: { speaker: string; startTime: number; endTime: number; text: string },
              idx: number
            ) => ({
              id: `seg-${Date.now()}-${Math.round(offsetSec)}-${idx}`,
              speaker: s.speaker || "ผู้พูด 1",
              startTime: Math.max(0, Number(s.startTime) || 0) + offsetSec,
              endTime: Math.max(1, Number(s.endTime) || 1) + offsetSec,
              text: String(s.text || "").trim(),
            })
          );
        }
        if (
          Array.isArray(parsed.detectedLanguages) &&
          parsed.detectedLanguages.length > 0
        ) {
          detectedLanguages = parsed.detectedLanguages;
        }
      } catch {
        // Keep parsed regex segments
      }
    }

    return { rawText, segments, detectedLanguages };
  } finally {
    if (uploadedFileName) {
      await ai.files.delete({ name: uploadedFileName }).catch(() => {});
    }
  }
}

async function runGeminiTranscription(params: {
  ai: GoogleGenAI;
  mode: string;
  durationSec: number;
  languageHint: string;
  mimeType: string;
  buffer?: Buffer;
  filePath?: string;
  preferredModel?: string;
  analysisModel?: string;
  usageAcc?: UsageAccumulator;
}) {
  const {
    ai,
    mode,
    languageHint,
    mimeType,
    buffer,
    filePath,
    preferredModel,
    analysisModel,
    usageAcc,
  } = params;
  let durationSec = params.durationSec;

  // If filePath is longer than CHUNK_SECONDS (5 min), split cleanly with ffmpeg
  if (filePath) {
    if (!durationSec) {
      durationSec = await probeMediaDuration(filePath);
    }
    if (usageAcc && durationSec > 0) {
      usageAcc.audioSeconds = Math.max(usageAcc.audioSeconds, Math.round(durationSec));
    }
    if (durationSec > CHUNK_SECONDS + 30) {
      const chunkDir = path.join(os.tmpdir(), `siamsound-chunks-${crypto.randomUUID()}`);
      await fs.mkdir(chunkDir, { recursive: true });
      try {
        const ext = path.extname(filePath) || ".mp3";
        const pattern = path.join(chunkDir, `part_%03d${ext}`);
        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-i",
            filePath,
            "-f",
            "segment",
            "-segment_time",
            String(CHUNK_SECONDS),
            "-c",
            "copy",
            pattern,
          ],
          { timeout: 120_000 }
        );

        const chunkFiles = (await fs.readdir(chunkDir))
          .filter((f) => f.startsWith("part_"))
          .sort();

        if (chunkFiles.length > 1) {
          const allRawTexts: string[] = [];
          const allSegments: Array<{
            id: string;
            speaker: string;
            startTime: number;
            endTime: number;
            text: string;
          }> = [];
          const langSet = new Set<string>();

          // Process chunks sequentially so audio token rate stays within API quota limits
          for (let i = 0; i < chunkFiles.length; i++) {
            const chunkPath = path.join(chunkDir, chunkFiles[i]);
            const chunkDur =
              (await probeMediaDuration(chunkPath)) || CHUNK_SECONDS;
            const offsetSec = i * CHUNK_SECONDS;
            try {
              const partResult = await transcribeSingleSegmentFile({
                ai,
                mode,
                durationSec: chunkDur,
                offsetSec,
                languageHint,
                mimeType,
                filePath: chunkPath,
                preferredModel,
                analysisModel,
                usageAcc,
              });
              allRawTexts.push(partResult.rawText);
              allSegments.push(...partResult.segments);
              partResult.detectedLanguages.forEach((l) => langSet.add(l));
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              if (msg.includes("EMPTY_TRANSCRIPT") && allSegments.length > 0) {
                continue;
              }
              throw err;
            }
          }

          if (allSegments.length > 0) {
            return {
              rawText: allRawTexts.join("\n"),
              segments: allSegments,
              detectedLanguages: Array.from(langSet),
            };
          }
        }
      } finally {
        await fs.rm(chunkDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }

  return transcribeSingleSegmentFile({
    ai,
    mode,
    durationSec,
    offsetSec: 0,
    languageHint,
    mimeType,
    filePath,
    buffer,
    preferredModel,
    analysisModel,
    usageAcc,
  });
}

async function processUrlTranscription(params: {
  url: string;
  mode?: string;
  languageHint?: string;
  includeAudioBase64?: boolean;
  cookiesTxt?: string;
  activeModels?: Partial<ActiveModelRouting>;
  usageAcc?: UsageAccumulator;
}) {
  const {
    url,
    mode = "diarize",
    languageHint = "th-en",
    includeAudioBase64 = true,
    cookiesTxt,
    activeModels,
    usageAcc,
  } = params;
  const workDir = path.join(os.tmpdir(), `siamsound-yt-${crypto.randomUUID()}`);

  try {
    const safeUrl = validateExternalMediaUrl(url);
    const ytVideoId = extractYouTubeVideoId(safeUrl);
    const canonicalYtUrl = ytVideoId
      ? `https://www.youtube.com/watch?v=${ytVideoId}`
      : null;
    const ytDlpBin = await ensureYtDlpBinary();
    const ai = getGeminiClient();

    await fs.mkdir(workDir, { recursive: true });

    let mediaTitle = safeUrl;
    let durationSec = 0;

    if (canonicalYtUrl) {
      const oembedTitle = await fetchYouTubeOEmbedTitle(canonicalYtUrl);
      if (oembedTitle) mediaTitle = oembedTitle;
    }

    // Optional cookies support (from request cookiesTxt or Secrets YTDLP_COOKIES)
    const cookieArgs: string[] = [];
    const effectiveCookies =
      cookiesTxt?.trim() || process.env.YTDLP_COOKIES || process.env.YOUTUBE_COOKIES;
    if (effectiveCookies?.trim()) {
      const cookiePath = path.join(workDir, "cookies.txt");
      const decoded = effectiveCookies.includes("\t") || effectiveCookies.includes("# Netscape")
        ? effectiveCookies
        : Buffer.from(effectiveCookies.trim(), "base64").toString("utf8");
      await fs.writeFile(cookiePath, decoded, "utf8");
      cookieArgs.push("--cookies", cookiePath);
    }

    let preflightBotBlocked = false;
    try {
      const { stdout: metaOut } = await execFileAsync(
        ytDlpBin,
        [
          "--dump-single-json",
          "--no-playlist",
          "--no-warnings",
          ...cookieArgs,
          safeUrl,
        ],
        { timeout: 30_000, maxBuffer: 10 * 1024 * 1024 }
      );
      const meta = JSON.parse(metaOut);
      if (meta.title) mediaTitle = String(meta.title);
      if (Number.isFinite(Number(meta.duration))) {
        durationSec = Math.round(Number(meta.duration));
      }
    } catch (metaErr) {
      const mText = metaErr instanceof Error ? metaErr.message : String(metaErr);
      if (
        mText.includes("Sign in to confirm you") ||
        mText.includes("not a bot")
      ) {
        preflightBotBlocked = true;
      }
    }

    try {
      if (preflightBotBlocked && canonicalYtUrl) {
        throw new Error("Sign in to confirm you're not a bot");
      }

      const outputTemplate = path.join(workDir, "audio.%(ext)s");
      await execFileAsync(
        ytDlpBin,
        [
          "--no-playlist",
          "--no-warnings",
          ...cookieArgs,
          "-x",
          "--audio-format",
          "mp3",
          "--audio-quality",
          "6",
          "--postprocessor-args",
          "ffmpeg:-ac 1 -ar 16000",
          "-o",
          outputTemplate,
          safeUrl,
        ],
        { timeout: 180_000, maxBuffer: 10 * 1024 * 1024 }
      );
    } catch (ytErr) {
      const errText = ytErr instanceof Error ? ytErr.message : String(ytErr);
      const isYouTubeBotCheck =
        errText.includes("Sign in to confirm you") ||
        errText.includes("not a bot") ||
        errText.includes("--cookies");

      if (canonicalYtUrl) {
        console.warn(
          `[SiamSound] yt-dlp failed on YouTube (${isYouTubeBotCheck ? "bot check" : "extract error"}), switching to Gemini native YouTube fallback...`
        );
        try {
          const directResult = await transcribeYouTubeDirectlyViaGemini({
            ai,
            canonicalUrl: canonicalYtUrl,
            mode,
            languageHint,
            preferredModel: activeModels?.youtubeModel,
            usageAcc,
          });
          const resolvedDuration = durationSec || directResult.estimatedDuration;
          if (usageAcc && resolvedDuration > 0) {
            usageAcc.audioSeconds = Math.max(usageAcc.audioSeconds, Math.round(resolvedDuration));
          }
          return {
            title: mediaTitle,
            durationSec: resolvedDuration,
            mimeType: "audio/mpeg",
            rawText: directResult.rawText,
            segments: directResult.segments,
            detectedLanguages: directResult.detectedLanguages,
          };
        } catch (fallbackErr) {
          const fbMsg =
            fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
          if (isYouTubeBotCheck) {
            throw new Error(
              `YouTube บล็อกการดึงเสียงจากเซิร์ฟเวอร์ (Bot Check) และระบบสำรอง Gemini (${fbMsg.slice(0, 120)}) ไม่สามารถเข้าถึงคลิปนี้ได้ แนะนำให้แนบไฟล์ cookies.txt ในช่องตัวเลือกเพิ่มเติม หรือดาวน์โหลดไฟล์มาอัปโหลดผ่านแท็บ "อัปโหลดไฟล์เสียง / วิดีโอ"`
            );
          }
          throw fallbackErr;
        }
      }

      if (isYouTubeBotCheck) {
        throw new Error(
          "แพลตฟอร์มต้นทางต้องการการยืนยันตัวตน (Bot Check / Cookies) กรุณาแนบไฟล์ cookies.txt หรือดาวน์โหลดไฟล์มาอัปโหลดโดยตรงผ่านแท็บ 'อัปโหลดไฟล์เสียง / วิดีโอ'"
        );
      }
      throw ytErr;
    }

    const files = await fs.readdir(workDir);
    const audioFile = files.find((f) => /\.(mp3|m4a|wav|webm|ogg|opus)$/i.test(f));
    if (!audioFile) {
      throw new Error("EMPTY_TRANSCRIPT: Could not extract an audio track from this URL.");
    }

    const audioPath = path.join(workDir, audioFile);
    const stats = await fs.stat(audioPath);
    if (!durationSec) {
      durationSec = await probeMediaDuration(audioPath);
    }
    if (usageAcc && durationSec > 0) {
      usageAcc.audioSeconds = Math.max(usageAcc.audioSeconds, Math.round(durationSec));
    }

    const ext = path.extname(audioFile).toLowerCase();
    const mimeType =
      ext === ".mp3"
        ? "audio/mpeg"
        : ext === ".m4a"
        ? "audio/mp4"
        : ext === ".wav"
        ? "audio/wav"
        : "audio/webm";

    const result = await runGeminiTranscription({
      ai,
      mode,
      durationSec,
      languageHint,
      mimeType,
      filePath: audioPath,
      preferredModel: activeModels?.sttModel,
      analysisModel: activeModels?.analysisModel,
      usageAcc,
    });

    let audioBase64: string | undefined;
    if (includeAudioBase64 && stats.size <= 12 * 1024 * 1024) {
      const buf = await fs.readFile(audioPath);
      audioBase64 = buf.toString("base64");
    }

    return {
      title: mediaTitle,
      durationSec,
      mimeType,
      audioBase64,
      ...result,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function runAnalyzeSegments(params: {
  segments: Array<{ id: string; speaker: string; text: string }>;
  task?: "proofread" | "summary" | "both";
  uiLang?: "th" | "en";
  preferredModel?: string;
  usageAcc?: UsageAccumulator;
}) {
  const { segments, task = "both", uiLang = "th", preferredModel, usageAcc } = params;
  const ai = getGeminiClient();
  const formattedInput = segments
    .map((s) => `[ID:${s.id}] (${s.speaker}): ${s.text}`)
    .join("\n");

  const responseLangInstruction =
    uiLang === "en"
      ? "Write the summary overview, keyPoints, and actionItems in concise English (while keeping Thai quotes/terms intact where helpful)."
      : "เขียนบทสรุป (overview), ประเด็นสำคัญ (keyPoints) และสิ่งที่ต้องทำต่อ (actionItems) เป็นภาษาไทยที่สละสลวย ชัดเจน อ่านง่าย";

  let response;
  let analyzeErr: unknown;
  const analyzeCandidates = prioritizeModel(preferredModel, [
    "gemini-4-hydrogen",
    "gemini-2.5-flash",
    "gemini-2.5-pro",
  ]);
  for (const modelName of analyzeCandidates) {
    try {
      const timeoutMs =
        modelName === "gemini-4-neon" ||
        modelName === "gemini-4-carbon" ||
        modelName === "gemini-2.5-pro"
          ? 40_000
          : modelName === "gemini-4-hydrogen"
          ? 16_000
          : 25_000;
      response = await ai.models.generateContent({
        model: modelName,
        contents: `Analyze the following transcript segments.
Task: ${task}
1. For Thai proofreading (proofreadSegments): Fix Thai spelling mistakes, tone marks, missing spaces between sentences/clauses, and proper English technical capitalization for EVERY segment ID while keeping the original meaning 100% faithful.
2. For summary: Provide a crisp executive overview, 3-6 key takeaways, and concrete action items (if any; otherwise suggest next documentation steps).
${responseLangInstruction}

Transcript:
${formattedInput}`,
        config: {
          abortSignal: AbortSignal.timeout(timeoutMs),
          ...(supportsGemini4Thinking(modelName)
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.OBJECT,
                properties: {
                  overview: { type: Type.STRING },
                  keyPoints: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  actionItems: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ["overview", "keyPoints", "actionItems"],
              },
              proofreadSegments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    proofreadText: { type: Type.STRING },
                  },
                  required: ["id", "proofreadText"],
                },
              },
            },
            required: ["summary", "proofreadSegments"],
          },
        },
      });
      addResponseUsage(usageAcc, modelName, response.usageMetadata);
      break;
    } catch (err) {
      analyzeErr = err;
      const errStr = err instanceof Error ? err.message : String(err);
      if (usageAcc && (errStr.includes("429") || errStr.includes("RESOURCE_EXHAUSTED"))) {
        usageAcc.rateLimitHits += 1;
      }
      if (!shouldFallbackToNextModel(err)) throw err;
    }
  }

  if (!response) {
    throw analyzeErr || new Error("No supported analysis model available.");
  }

  return JSON.parse((response.text ?? "{}").trim());
}

async function runTextToSpeech(params: {
  mode?: "single" | "dialogue";
  script: string;
  secondaryScript?: string;
  voiceName?: string;
  secondaryVoiceName?: string;
  stylePrompt?: string;
  speaker1Name?: string;
  speaker2Name?: string;
  preferredModel?: string;
  usageAcc?: UsageAccumulator;
}) {
  const {
    mode = "single",
    script,
    secondaryScript,
    voiceName = "Kore",
    secondaryVoiceName = "Puck",
    stylePrompt = "Clear, warm, natural studio narrator",
    speaker1Name = "Host",
    speaker2Name = "Guest",
    preferredModel,
    usageAcc,
  } = params;

  const ai = getGeminiClient();
  let response;
  let ttsErr: unknown;
  const ttsModels = prioritizeModel(preferredModel, [
    "gemini-3.8-flash-tts",
    "gemini-3.8-flash-lite-tts",
    "gemini-2.5-flash-preview-tts",
  ]);
  for (const ttsModel of ttsModels) {
    try {
      const supportsSpeechMeta = ttsModel.startsWith("gemini-3.8-flash");
      if (mode === "dialogue" && secondaryScript?.trim()) {
        const s1 = speaker1Name.trim() || "Host";
        const s2 = speaker2Name.trim() || "Guest";
        response = await ai.models.generateContent({
          model: ttsModel,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `${s1}: ${script.trim()}`,
                  ...(supportsSpeechMeta
                    ? {
                        speechMetadata: {
                          speaker: s1,
                          style: stylePrompt || "Natural, expressive host",
                        },
                      }
                    : {}),
                },
                {
                  text: `${s2}: ${secondaryScript.trim()}`,
                  ...(supportsSpeechMeta
                    ? {
                        speechMetadata: {
                          speaker: s2,
                          style: "Articulate, engaging co-host",
                        },
                      }
                    : {}),
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: s1,
                    voiceConfig: { prebuiltVoiceConfig: { voiceName } },
                  },
                  {
                    speaker: s2,
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: secondaryVoiceName },
                    },
                  },
                ],
              },
            },
          },
        });
      } else {
        response = await ai.models.generateContent({
          model: ttsModel,
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: supportsSpeechMeta
                    ? script.trim()
                    : `${stylePrompt ? `[Style: ${stylePrompt}] ` : ""}${script.trim()}`,
                  ...(supportsSpeechMeta
                    ? {
                        speechMetadata: {
                          style: stylePrompt || "Clear, natural studio voice",
                        },
                      }
                    : {}),
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });
      }
      addResponseUsage(usageAcc, ttsModel, response.usageMetadata);
      break;
    } catch (err) {
      ttsErr = err;
      const errStr = err instanceof Error ? err.message : String(err);
      if (usageAcc && (errStr.includes("429") || errStr.includes("RESOURCE_EXHAUSTED"))) {
        usageAcc.rateLimitHits += 1;
      }
      if (!shouldFallbackToNextModel(err)) throw err;
    }
  }

  if (!response) {
    throw ttsErr || new Error("No supported TTS model available.");
  }

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

  if (!base64Audio) {
    throw new Error("TTS model returned no audio output.");
  }

  return { audioBase64: base64Audio, mimeType: "audio/wav" };
}

function optionalApiBearerAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const token = process.env.SIAMSOUND_API_TOKEN;
  if (!token) {
    next();
    return;
  }
  const auth = req.headers.authorization || "";
  if (auth === `Bearer ${token}`) {
    next();
    return;
  }
  res.status(401).json({ error: "Unauthorized: Invalid or missing Bearer token." });
}

async function resolveAuthenticatedMember(
  req: express.Request
): Promise<VerifiedFirebaseUser> {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    throw new Error("UNAUTHENTICATED: กรุณาเข้าสู่ระบบด้วยบัญชี Google ก่อนใช้งาน");
  }
  const idToken = header.slice(7).trim();
  return verifyFirebaseIdToken(idToken);
}

// =========================================================================
// Internal UI Endpoints (/api/*) — Member Auth + Quota Metered
// =========================================================================

app.post("/api/transcribe", upload.single("audio"), async (req, res) => {
  const tmpDir = path.join(os.tmpdir(), `siamsound-up-${crypto.randomUUID()}`);
  let authedUser: VerifiedFirebaseUser | null = null;
  let usageAcc: UsageAccumulator | undefined;
  try {
    authedUser = await resolveAuthenticatedMember(req);
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "No audio file provided." });
      return;
    }

    const mode = String(req.body.mode || "diarize");
    const durationSec = Number(req.body.durationSec || 0);
    const languageHint = String(req.body.languageHint || "th-en");
    const { activeModels } = await enforceQuotaForUser(authedUser, durationSec);
    usageAcc = createUsageAccumulator(durationSec);

    const ai = getGeminiClient();
    const mimeType = normalizeAudioMimeType(file.mimetype || "audio/mpeg");

    // If audio is long (> 5 min), write to temp file so ffmpeg can chunk cleanly
    if (durationSec > CHUNK_SECONDS + 30) {
      await fs.mkdir(tmpDir, { recursive: true });
      const ext =
        mimeType.includes("wav")
          ? ".wav"
          : mimeType.includes("mp4")
          ? ".m4a"
          : mimeType.includes("webm")
          ? ".webm"
          : ".mp3";
      const filePath = path.join(tmpDir, `upload${ext}`);
      await fs.writeFile(filePath, file.buffer);
      const result = await runGeminiTranscription({
        ai,
        mode,
        durationSec,
        languageHint,
        mimeType,
        filePath,
        preferredModel: activeModels.sttModel,
        analysisModel: activeModels.analysisModel,
        usageAcc,
      });
      await recordUsageToFirestore({
        user: authedUser,
        action: "stt_file",
        acc: usageAcc,
        status: "ok",
      });
      res.json({ ...result, usage: usageAcc });
      return;
    }

    const result = await runGeminiTranscription({
      ai,
      mode,
      durationSec,
      languageHint,
      mimeType,
      buffer: file.buffer,
      preferredModel: activeModels.sttModel,
      analysisModel: activeModels.analysisModel,
      usageAcc,
    });
    await recordUsageToFirestore({
      user: authedUser,
      action: "stt_file",
      acc: usageAcc,
      status: "ok",
    });
    res.json({ ...result, usage: usageAcc });
  } catch (err) {
    if (authedUser && usageAcc && usageAcc.rateLimitHits > 0) {
      await recordUsageToFirestore({
        user: authedUser,
        action: "stt_file",
        acc: usageAcc,
        status: "rate_limited",
      });
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (rawMsg.includes("EMPTY_TRANSCRIPT")) {
      res.status(422).json({ error: rawMsg.replace("EMPTY_TRANSCRIPT: ", "") });
      return;
    }
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

app.post("/api/transcribe-url", async (req, res) => {
  let authedUser: VerifiedFirebaseUser | null = null;
  let usageAcc: UsageAccumulator | undefined;
  try {
    authedUser = await resolveAuthenticatedMember(req);
    const { url, mode = "diarize", languageHint = "th-en", cookiesTxt } = req.body as {
      url?: string;
      mode?: string;
      languageHint?: string;
      cookiesTxt?: string;
    };

    if (!url?.trim()) {
      res.status(400).json({ error: "Media URL is required." });
      return;
    }

    const { activeModels } = await enforceQuotaForUser(authedUser, 0);
    usageAcc = createUsageAccumulator(0);

    const result = await processUrlTranscription({
      url,
      mode,
      languageHint,
      includeAudioBase64: true,
      cookiesTxt,
      activeModels,
      usageAcc,
    });
    await recordUsageToFirestore({
      user: authedUser,
      action: "stt_url",
      acc: usageAcc,
      status: "ok",
    });
    res.json({ ...result, usage: usageAcc });
  } catch (err) {
    if (authedUser && usageAcc && usageAcc.rateLimitHits > 0) {
      await recordUsageToFirestore({
        user: authedUser,
        action: "stt_url",
        acc: usageAcc,
        status: "rate_limited",
      });
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (rawMsg.includes("EMPTY_TRANSCRIPT")) {
      res.status(422).json({ error: rawMsg.replace("EMPTY_TRANSCRIPT: ", "") });
      return;
    }
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

app.post("/api/analyze", async (req, res) => {
  let authedUser: VerifiedFirebaseUser | null = null;
  let usageAcc: UsageAccumulator | undefined;
  try {
    authedUser = await resolveAuthenticatedMember(req);
    const { segments, task = "both", uiLang = "th" } = req.body as {
      segments: Array<{ id: string; speaker: string; text: string }>;
      task?: "proofread" | "summary" | "both";
      uiLang?: "th" | "en";
    };

    if (!Array.isArray(segments) || segments.length === 0) {
      res.status(400).json({ error: "No transcript segments provided." });
      return;
    }

    const { activeModels } = await enforceQuotaForUser(authedUser, 0);
    usageAcc = createUsageAccumulator(0);

    const parsed = await runAnalyzeSegments({
      segments,
      task,
      uiLang,
      preferredModel: activeModels.analysisModel,
      usageAcc,
    });
    await recordUsageToFirestore({
      user: authedUser,
      action: "analyze",
      acc: usageAcc,
      status: "ok",
    });
    res.json({ ...parsed, usage: usageAcc });
  } catch (err) {
    if (authedUser && usageAcc && usageAcc.rateLimitHits > 0) {
      await recordUsageToFirestore({
        user: authedUser,
        action: "analyze",
        acc: usageAcc,
        status: "rate_limited",
      });
    }
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

app.post("/api/tts", async (req, res) => {
  let authedUser: VerifiedFirebaseUser | null = null;
  let usageAcc: UsageAccumulator | undefined;
  try {
    authedUser = await resolveAuthenticatedMember(req);
    const body = req.body as {
      mode?: "single" | "dialogue";
      script: string;
      secondaryScript?: string;
      voiceName?: string;
      secondaryVoiceName?: string;
      stylePrompt?: string;
      speaker1Name?: string;
      speaker2Name?: string;
    };

    if (!body.script?.trim()) {
      res.status(400).json({ error: "Text script is required." });
      return;
    }

    const { activeModels } = await enforceQuotaForUser(authedUser, 0);
    usageAcc = createUsageAccumulator(0);

    const result = await runTextToSpeech({
      ...body,
      preferredModel: activeModels.ttsModel,
      usageAcc,
    });
    await recordUsageToFirestore({
      user: authedUser,
      action: "tts",
      acc: usageAcc,
      status: "ok",
    });
    res.json({ ...result, usage: usageAcc });
  } catch (err) {
    if (authedUser && usageAcc && usageAcc.rateLimitHits > 0) {
      await recordUsageToFirestore({
        user: authedUser,
        action: "tts",
        acc: usageAcc,
        status: "rate_limited",
      });
    }
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// Admin-only endpoint: check which models are currently accessible via active GEMINI_API_KEY
app.get("/api/admin/available-models", async (req, res) => {
  try {
    const authedUser = await resolveAuthenticatedMember(req);
    const { isAdmin, activeModels, tierName } = await enforceQuotaForUser(authedUser, 0);
    if (!isAdmin) {
      res.status(403).json({ error: "Admin privileges required." });
      return;
    }

    const ai = getGeminiClient();
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    const models: string[] = [];
    for await (const m of pager) {
      const name = (m.name || "").replace(/^models\//, "");
      if (name && name.includes("gemini")) {
        models.push(name);
      }
    }
    models.sort();
    res.json({
      checkedAt: Date.now(),
      tierName,
      activeModels,
      totalGeminiModels: models.length,
      availableModels: models,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// =========================================================================
// Public Developer REST API (/api/v1/*)
// =========================================================================

app.get("/api/v1/health", async (_req, res) => {
  let ytDlpVersion = "unavailable";
  let ffmpegAvailable = false;
  try {
    const bin = await ensureYtDlpBinary();
    const { stdout } = await execFileAsync(bin, ["--version"], { timeout: 5000 });
    ytDlpVersion = stdout.trim();
  } catch {
    // Ignore
  }
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 3000 });
    ffmpegAvailable = true;
  } catch {
    // Ignore
  }

  res.json({
    service: "SiamSound Studio",
    version: APP_VERSION,
    status: "ok",
    activeModels: getLastObservedActiveModels(),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    apiTokenProtected: Boolean(process.env.SIAMSOUND_API_TOKEN),
    ytDlpVersion,
    ffmpegAvailable,
    mcpEndpoint: "/mcp",
    openApiSpec: "/api/v1/openapi.json",
    mcpTools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
  });
});

app.get("/api/v1/openapi.json", (req, res) => {
  const baseUrl = `${req.protocol}://${req.get("host")}`;
  res.json({
    openapi: "3.0.3",
    info: {
      title: "SiamSound Studio REST API",
      version: APP_VERSION,
      description:
        "Thai-first Speech-to-Text, yt-dlp URL media extraction, Thai proofreading, and Text-to-Speech API.",
    },
    servers: [{ url: baseUrl }],
    paths: {
      "/api/v1/health": {
        get: { summary: "Check service, Gemini, yt-dlp, and ffmpeg readiness" },
      },
      "/api/v1/transcribe-url": {
        post: {
          summary: "Extract audio from video/audio URL via yt-dlp and transcribe to Thai/EN text",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["url"],
                  properties: {
                    url: { type: "string" },
                    mode: { type: "string", enum: ["diarize", "standard", "clean_thai"] },
                    languageHint: { type: "string", enum: ["th-en", "th", "en"] },
                    includeSummary: { type: "boolean" },
                    outputFormat: { type: "string", enum: ["json", "txt", "srt"] },
                  },
                },
              },
            },
          },
        },
      },
      "/api/v1/transcribe-file": {
        post: {
          summary: "Upload an audio/video file (multipart field 'audio') and transcribe",
        },
      },
      "/api/v1/analyze": {
        post: {
          summary: "Proofread Thai transcript segments and generate executive summary",
        },
      },
      "/api/v1/tts": {
        post: {
          summary: "Synthesize Thai or English text into WAV audio",
        },
      },
    },
  });
});

app.post("/api/v1/transcribe-url", optionalApiBearerAuth, async (req, res) => {
  try {
    const {
      url,
      mode = "diarize",
      languageHint = "th-en",
      includeSummary = false,
      outputFormat = "json",
      cookiesTxt,
    } = req.body as {
      url?: string;
      mode?: string;
      languageHint?: string;
      includeSummary?: boolean;
      outputFormat?: "json" | "txt" | "srt";
      cookiesTxt?: string;
    };

    if (!url?.trim()) {
      res.status(400).json({ error: "Field 'url' is required." });
      return;
    }

    const result = await processUrlTranscription({
      url,
      mode,
      languageHint,
      includeAudioBase64: false,
      cookiesTxt,
    });

    let summary;
    if (includeSummary && result.segments.length > 0) {
      const analysis = await runAnalyzeSegments({
        segments: result.segments.map((s) => ({
          id: s.id,
          speaker: s.speaker,
          text: s.text,
        })),
        task: "both",
        uiLang: "th",
      });
      summary = analysis.summary;
    }

    if (outputFormat === "txt") {
      const txt = result.segments
        .map((s) => `[${Math.floor(s.startTime / 60).toString().padStart(2, "0")}:${Math.floor(s.startTime % 60).toString().padStart(2, "0")}] ${s.speaker}: ${s.text}`)
        .join("\n");
      res.type("text/plain; charset=utf-8").send(txt);
      return;
    }

    if (outputFormat === "srt") {
      const toSrt = (sec: number) => {
        const h = Math.floor(sec / 3600).toString().padStart(2, "0");
        const m = Math.floor((sec % 3600) / 60).toString().padStart(2, "0");
        const s = Math.floor(sec % 60).toString().padStart(2, "0");
        return `${h}:${m}:${s},000`;
      };
      const srt = result.segments
        .map(
          (seg, i) =>
            `${i + 1}\n${toSrt(seg.startTime)} --> ${toSrt(
              Math.max(seg.endTime, seg.startTime + 1)
            )}\n${seg.speaker}: ${seg.text}`
        )
        .join("\n\n");
      res.type("text/plain; charset=utf-8").send(srt);
      return;
    }

    res.json({
      title: result.title,
      durationSec: result.durationSec,
      detectedLanguages: result.detectedLanguages,
      segments: result.segments,
      ...(summary ? { summary } : {}),
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (rawMsg.includes("EMPTY_TRANSCRIPT")) {
      res.status(422).json({ error: rawMsg.replace("EMPTY_TRANSCRIPT: ", "") });
      return;
    }
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

app.post(
  "/api/v1/transcribe-file",
  optionalApiBearerAuth,
  upload.single("audio"),
  async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: "Multipart field 'audio' is required." });
        return;
      }
      const mode = String(req.body.mode || "diarize");
      const durationSec = Number(req.body.durationSec || 0);
      const languageHint = String(req.body.languageHint || "th-en");
      const ai = getGeminiClient();
      const result = await runGeminiTranscription({
        ai,
        mode,
        durationSec,
        languageHint,
        mimeType: normalizeAudioMimeType(file.mimetype || "audio/mpeg"),
        buffer: file.buffer,
      });
      res.json(result);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      if (rawMsg.includes("EMPTY_TRANSCRIPT")) {
        res.status(422).json({ error: rawMsg.replace("EMPTY_TRANSCRIPT: ", "") });
        return;
      }
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  }
);

app.post("/api/v1/analyze", optionalApiBearerAuth, async (req, res) => {
  try {
    const { segments, task = "both", uiLang = "th" } = req.body as {
      segments?: Array<{ id: string; speaker: string; text: string }>;
      task?: "proofread" | "summary" | "both";
      uiLang?: "th" | "en";
    };
    if (!Array.isArray(segments) || segments.length === 0) {
      res.status(400).json({ error: "Array 'segments' is required." });
      return;
    }
    const parsed = await runAnalyzeSegments({ segments, task, uiLang });
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

app.post("/api/v1/tts", optionalApiBearerAuth, async (req, res) => {
  try {
    const body = req.body as {
      mode?: "single" | "dialogue";
      script?: string;
      secondaryScript?: string;
      voiceName?: string;
      secondaryVoiceName?: string;
      stylePrompt?: string;
      format?: "json" | "wav";
    };
    if (!body.script?.trim()) {
      res.status(400).json({ error: "Field 'script' is required." });
      return;
    }
    const result = await runTextToSpeech({
      ...body,
      script: body.script,
    });
    if (body.format === "wav") {
      const wavBuf = Buffer.from(result.audioBase64, "base64");
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Disposition", 'attachment; filename="siamsound-tts.wav"');
      res.send(wavBuf);
      return;
    }
    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
  }
});

// =========================================================================
// MCP (Model Context Protocol) JSON-RPC 2.0 Streamable HTTP Endpoint (/mcp)
// =========================================================================

const MCP_TOOLS = [
  {
    name: "transcribe_media_url",
    description:
      "Extract speech audio from a public video or audio URL (YouTube, Facebook Reel, TikTok, X, SoundCloud, MP3/MP4) using yt-dlp and transcribe it to accurate Thai/English text with timestamps and speaker labels.",
    inputSchema: {
      type: "object",
      properties: {
        url: {
          type: "string",
          description: "Public http:// or https:// media URL to transcribe",
        },
        mode: {
          type: "string",
          enum: ["diarize", "standard", "clean_thai"],
          description: "Transcription style (default: diarize)",
        },
        languageHint: {
          type: "string",
          enum: ["th-en", "th", "en"],
          description: "Primary spoken language hint (default: th-en)",
        },
        includeSummary: {
          type: "boolean",
          description: "Whether to also generate Thai executive summary & key points",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "proofread_and_summarize_thai",
    description:
      "Proofread Thai transcript text (fixing spelling, tone marks, and spacing) and generate an executive summary with key points and action items.",
    inputSchema: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "Thai or mixed Thai-English transcript text to analyze",
        },
        uiLang: {
          type: "string",
          enum: ["th", "en"],
          description: "Summary output language (default: th)",
        },
      },
      required: ["text"],
    },
  },
  {
    name: "text_to_speech",
    description:
      "Synthesize Thai or English text into spoken WAV audio (returns base64 WAV + byte size).",
    inputSchema: {
      type: "object",
      properties: {
        script: { type: "string", description: "Text to convert to speech" },
        voiceName: {
          type: "string",
          enum: ["Kore", "Puck", "Charon", "Fenrir", "Zephyr"],
        },
        stylePrompt: { type: "string" },
      },
      required: ["script"],
    },
  },
  {
    name: "get_studio_capabilities",
    description:
      "Inspect SiamSound Studio server version, Gemini API availability, yt-dlp version, and ffmpeg readiness.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
];

app.get("/mcp", optionalApiBearerAuth, (_req, res) => {
  res.json({
    protocol: "model-context-protocol",
    protocolVersion: "2024-11-05",
    transport: "streamable-http",
    serverInfo: {
      name: "siamsound-studio-mcp",
      version: APP_VERSION,
    },
    tools: MCP_TOOLS.map((t) => t.name),
  });
});

app.post("/mcp", optionalApiBearerAuth, async (req, res) => {
  const rpc = req.body as {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  };

  if (!rpc || rpc.jsonrpc !== "2.0" || !rpc.method) {
    res.status(400).json({
      jsonrpc: "2.0",
      id: rpc?.id ?? null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." },
    });
    return;
  }

  const reply = (result: unknown) => {
    res.json({ jsonrpc: "2.0", id: rpc.id ?? null, result });
  };

  try {
    if (rpc.method === "initialize") {
      reply({
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: {
          name: "siamsound-studio-mcp",
          version: APP_VERSION,
        },
      });
      return;
    }

    if (rpc.method === "notifications/initialized") {
      res.status(204).end();
      return;
    }

    if (rpc.method === "ping") {
      reply({});
      return;
    }

    if (rpc.method === "tools/list") {
      reply({ tools: MCP_TOOLS });
      return;
    }

    if (rpc.method === "tools/call") {
      const toolName = String(rpc.params?.name || "");
      const args = (rpc.params?.arguments || {}) as Record<string, unknown>;

      if (toolName === "get_studio_capabilities") {
        let ytDlpVersion = "unavailable";
        try {
          const bin = await ensureYtDlpBinary();
          const { stdout } = await execFileAsync(bin, ["--version"], {
            timeout: 5000,
          });
          ytDlpVersion = stdout.trim();
        } catch {
          // Ignore
        }
        reply({
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  service: "SiamSound Studio",
                  version: APP_VERSION,
                  geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
                  ytDlpVersion,
                  supportedTools: MCP_TOOLS.map((t) => t.name),
                },
                null,
                2
              ),
            },
          ],
        });
        return;
      }

      if (toolName === "transcribe_media_url") {
        const url = String(args.url || "");
        if (!url) {
          throw new Error("Argument 'url' is required.");
        }
        const result = await processUrlTranscription({
          url,
          mode: String(args.mode || "diarize"),
          languageHint: String(args.languageHint || "th-en"),
          includeAudioBase64: false,
        });

        let summary;
        if (args.includeSummary && result.segments.length > 0) {
          const analysis = await runAnalyzeSegments({
            segments: result.segments.map((s) => ({
              id: s.id,
              speaker: s.speaker,
              text: s.text,
            })),
            task: "both",
            uiLang: "th",
          });
          summary = analysis.summary;
        }

        reply({
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  title: result.title,
                  durationSec: result.durationSec,
                  detectedLanguages: result.detectedLanguages,
                  segments: result.segments,
                  ...(summary ? { summary } : {}),
                },
                null,
                2
              ),
            },
          ],
        });
        return;
      }

      if (toolName === "proofread_and_summarize_thai") {
        const text = String(args.text || "").trim();
        if (!text) throw new Error("Argument 'text' is required.");
        const segments = text
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .map((line, i) => ({
            id: `mcp-seg-${i}`,
            speaker: "ผู้พูด 1",
            text: line,
          }));
        const parsed = await runAnalyzeSegments({
          segments,
          task: "both",
          uiLang: args.uiLang === "en" ? "en" : "th",
        });
        reply({
          content: [{ type: "text", text: JSON.stringify(parsed, null, 2) }],
        });
        return;
      }

      if (toolName === "text_to_speech") {
        const script = String(args.script || "").trim();
        if (!script) throw new Error("Argument 'script' is required.");
        const tts = await runTextToSpeech({
          mode: "single",
          script,
          voiceName: String(args.voiceName || "Kore"),
          stylePrompt: args.stylePrompt ? String(args.stylePrompt) : undefined,
        });
        reply({
          content: [
            {
              type: "text",
              text: JSON.stringify({
                mimeType: tts.mimeType,
                base64Length: tts.audioBase64.length,
                audioBase64: tts.audioBase64,
              }),
            },
          ],
        });
        return;
      }

      res.status(404).json({
        jsonrpc: "2.0",
        id: rpc.id ?? null,
        error: { code: -32601, message: `Unknown tool: ${toolName}` },
      });
      return;
    }

    res.status(404).json({
      jsonrpc: "2.0",
      id: rpc.id ?? null,
      error: { code: -32601, message: `Method not found: ${rpc.method}` },
    });
  } catch (err) {
    res.json({
      jsonrpc: "2.0",
      id: rpc.id ?? null,
      result: {
        isError: true,
        content: [
          {
            type: "text",
            text: err instanceof Error ? err.message : String(err),
          },
        ],
      },
    });
  }
});

async function startServer() {
  const server = http.createServer(app);

  // Real-Time Live Transcription WebSocket Bridge (gemini-3.5-transcribe-live)
  const wss = new WebSocketServer({ server, path: "/ws/live" });

  wss.on("connection", async (clientWs: WebSocket, req) => {
    let session: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null = null;
    let authedUser: VerifiedFirebaseUser | null = null;
    let liveModelUsed = "gemini-3.5-transcribe-live";
    let pcmBytesSent = 0;
    let outputChars = 0;

    try {
      const reqUrl = new URL(req.url || "/ws/live", `http://${req.headers.host || "localhost"}`);
      const token = reqUrl.searchParams.get("token") || "";
      authedUser = await verifyFirebaseIdToken(token);
      const { activeModels } = await enforceQuotaForUser(authedUser, 0);

      const ai = getGeminiClient();
      const liveModels = prioritizeModel(activeModels.liveModel, [
        "gemini-3.5-transcribe-live",
        "gemini-3.8-live",
        "gemini-2.5-flash-native-audio-preview-12-2025",
      ]);
      let liveErr: unknown;

      for (const liveModel of liveModels) {
        try {
          const isDedicatedTranscribe = liveModel === "gemini-3.5-transcribe-live";
          session = await ai.live.connect({
            model: liveModel,
            config: {
              responseModalities: [
                isDedicatedTranscribe ? Modality.TEXT : Modality.AUDIO,
              ],
              inputAudioTranscription: isDedicatedTranscribe
                ? { languageCodes: [] }
                : {},
            },
            callbacks: {
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (content?.interimInputTranscription?.text) {
                  if (clientWs.readyState === WebSocket.OPEN) {
                    clientWs.send(
                      JSON.stringify({
                        type: "interim",
                        text: content.interimInputTranscription.text,
                      })
                    );
                  }
                }
                if (content?.inputTranscription?.text) {
                  outputChars += content.inputTranscription.text.length;
                  if (clientWs.readyState === WebSocket.OPEN) {
                    clientWs.send(
                      JSON.stringify({
                        type: "final",
                        text: content.inputTranscription.text,
                      })
                    );
                  }
                }
              },
              onerror: (e) => {
                if (clientWs.readyState === WebSocket.OPEN) {
                  clientWs.send(
                    JSON.stringify({
                      type: "error",
                      message: String(e),
                    })
                  );
                }
              },
            },
          });
          liveModelUsed = liveModel;
          break;
        } catch (err) {
          liveErr = err;
          if (!shouldFallbackToNextModel(err)) throw err;
        }
      }

      if (!session) {
        throw liveErr || new Error("No supported live transcription model available.");
      }

      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: "ready" }));
      }
    } catch (err) {
      const formatted = formatGeminiError(err);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: "error",
            message: formatted.message,
          })
        );
      }
      clientWs.close();
      return;
    }

    clientWs.on("message", (data) => {
      if (!session) return;
      try {
        const parsed = JSON.parse(data.toString());
        if (parsed.audio) {
          pcmBytesSent += Math.floor((String(parsed.audio).length * 3) / 4);
          session.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: "audio/pcm;rate=16000" },
          });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on("close", () => {
      try {
        session?.close();
      } catch {
        // Ignore close error
      }
      session = null;

      if (authedUser && pcmBytesSent > 0) {
        const audioSeconds = Math.max(1, Math.round(pcmBytesSent / 32000));
        const acc = createUsageAccumulator(audioSeconds);
        acc.modelUsed = liveModelUsed;
        acc.promptTokens = audioSeconds * 32;
        acc.candidatesTokens = Math.max(1, Math.round(outputChars * 1.2));
        acc.totalTokens = acc.promptTokens + acc.candidatesTokens;
        void recordUsageToFirestore({
          user: authedUser,
          action: "stt_live",
          acc,
          status: "ok",
        });
      }
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(
      `SiamSound Studio v${APP_VERSION} listening on http://0.0.0.0:${PORT}`
    );
  });
}

startServer();
