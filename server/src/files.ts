// Arquivos em disco: um WAV por versão de áudio, uma referência por voz, cache de MP3.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { AUDIO_DIR, MP3_DIR, VOICE_DIR } from "./db.ts";
import { parseWav } from "./wav.ts";

const MIME: Record<string, string> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  flac: "audio/flac",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  webm: "audio/webm",
};

export const extOf = (mime: string) =>
  Object.entries(MIME).find(([, m]) => m === mime)?.[0] ?? "wav";

/** data URL → bytes (o upload de voz e o WAV gerado no navegador chegam assim) */
export function fromDataUrl(dataUrl: string): { bytes: Buffer; mime: string } {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!m) throw new Error("data URL inválida");
  const mime = m[1] || "application/octet-stream";
  const bytes = m[2] ? Buffer.from(m[3], "base64") : Buffer.from(decodeURIComponent(m[3]), "binary");
  return { bytes, mime };
}

export function toDataUrl(bytes: Buffer, mime: string) {
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

// ---------------------------------------------------------------- áudio

export function saveVersion(audioId: string, versionId: string, wav: Buffer) {
  const dir = join(AUDIO_DIR, audioId);
  mkdirSync(dir, { recursive: true });
  const rel = join(audioId, `${versionId}.wav`);
  writeFileSync(join(AUDIO_DIR, rel), wav);
  return rel;
}

export const audioPath = (rel: string) => join(AUDIO_DIR, rel);
export const hasAudio = (rel: string) => Boolean(rel) && existsSync(audioPath(rel));

export function removeAudioDir(audioId: string) {
  rmSync(join(AUDIO_DIR, audioId), { recursive: true, force: true });
}

export const wavBytesOf = (rel: string) => readFileSync(audioPath(rel));

export const msOfWav = (wav: Buffer) => {
  const { pcm, sampleRate } = parseWav(wav);
  return Math.round((pcm.length / sampleRate) * 1000);
};

// ---------------------------------------------------------------- voz

export function saveVoiceRef(voiceId: string, dataUrl: string) {
  const { bytes, mime } = fromDataUrl(dataUrl);
  const ext = extOf(mime);
  const rel = `${voiceId}.${ext}`;
  writeFileSync(join(VOICE_DIR, rel), bytes);
  return { path: rel, mime };
}

export const voiceRefDataUrl = (rel: string) => {
  const ext = rel.split(".").pop() || "wav";
  return toDataUrl(readFileSync(join(VOICE_DIR, rel)), MIME[ext] || "audio/wav");
};

export const removeVoiceRef = (rel: string) => {
  if (rel) rmSync(join(VOICE_DIR, rel), { force: true });
};

// ---------------------------------------------------------------- mp3

export const mp3Path = (audioId: string, versionId: string) => join(MP3_DIR, `${audioId}-${versionId}.mp3`);
export const hasMp3 = (audioId: string, versionId: string) => existsSync(mp3Path(audioId, versionId));
export const saveMp3 = (audioId: string, versionId: string, bytes: Buffer) =>
  writeFileSync(mp3Path(audioId, versionId), bytes);
