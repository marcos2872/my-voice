// Arquivos em disco: um WAV por versão de áudio, uma referência por voz, cache de MP3.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AUDIO_DIR, VOICE_DIR } from "./db.ts";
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

/** o motor (audio.cpp/SGLang) aceita referência em WAV; converte mp3/webm/etc. com ffmpeg */
const isWav = (bytes: Buffer) =>
  bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WAVE";

export function toWav(bytes: Buffer): Buffer {
  if (isWav(bytes)) return bytes;
  // saída em arquivo (não pipe): ffmpeg grava os tamanhos RIFF/data corretos,
  // que o parser do motor exige. Em pipe ele escreve 0xffffffff (streaming).
  // -map_metadata/-bitexact remove o chunk LIST/INFO: o parser do Higgs aceita
  // somente fmt + data.
  const dir = mkdtempSync(join(tmpdir(), "myvoice-wav-"));
  const out = join(dir, "ref.wav");
  try {
    const r = spawnSync(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-nostdin", "-i", "pipe:0", "-vn", "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-f", "wav", "-y", out],
      { input: bytes, maxBuffer: 64 * 1024 * 1024 },
    );
    if (r.error || r.status !== 0) {
      throw new Error(`não consegui converter a amostra para WAV: ${(r.stderr?.toString() || r.error?.message || "ffmpeg falhou").trim()}`);
    }
    return readFileSync(out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function saveVoiceRef(voiceId: string, dataUrl: string) {
  const { bytes } = fromDataUrl(dataUrl);
  const wav = toWav(bytes);
  const rel = `${voiceId}.wav`;
  writeFileSync(join(VOICE_DIR, rel), wav);
  return { path: rel, mime: "audio/wav", bytes: wav };
}

export const voiceRefDataUrl = (rel: string) => {
  const bytes = readFileSync(join(VOICE_DIR, rel));
  if (isWav(bytes)) return toDataUrl(bytes, "audio/wav");
  // amostras salvas antes da conversão automática: converte uma vez e guarda o cache
  const cached = join(VOICE_DIR, `${rel}.wav`);
  if (!existsSync(cached)) writeFileSync(cached, toWav(bytes));
  return toDataUrl(readFileSync(cached), "audio/wav");
};

export const removeVoiceRef = (rel: string) => {
  if (rel) {
    rmSync(join(VOICE_DIR, rel), { force: true });
    rmSync(join(VOICE_DIR, `${rel}.wav`), { force: true });
  }
};

// ---------------------------------------------------------------- mp3

// o MP3 mora na pasta do áudio: removeAudioDir apaga o cache junto com o WAV
export const mp3Path = (audioId: string, versionId: string) => join(AUDIO_DIR, audioId, `${versionId}.mp3`);
export const hasMp3 = (audioId: string, versionId: string) => existsSync(mp3Path(audioId, versionId));
export const saveMp3 = (audioId: string, versionId: string, bytes: Buffer) => {
  mkdirSync(join(AUDIO_DIR, audioId), { recursive: true });
  writeFileSync(mp3Path(audioId, versionId), bytes);
};
