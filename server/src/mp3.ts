// WAV → MP3 no server (lamejs), com cache em disco por versão.

import { readFileSync } from "node:fs";
import { Mp3Encoder } from "@breezystack/lamejs";
import { hasMp3, mp3Path, saveMp3, wavBytesOf } from "./files.ts";
import { parseWav } from "./wav.ts";

export function wavToMp3(wav: Buffer, kbps = 128): Buffer {
  const { pcm, sampleRate } = parseWav(wav);
  const enc = new Mp3Encoder(1, sampleRate, kbps);
  const parts: Buffer[] = [];
  const block = 1152;
  for (let i = 0; i < pcm.length; i += block) {
    const chunk = enc.encodeBuffer(pcm.subarray(i, i + block));
    if (chunk.length) parts.push(Buffer.from(chunk));
  }
  const tail = enc.flush();
  if (tail.length) parts.push(Buffer.from(tail));
  return Buffer.concat(parts);
}

export function mp3Of(audioId: string, versionId: string, wavRel: string): Buffer {
  if (hasMp3(audioId, versionId)) return readFileSync(mp3Path(audioId, versionId));
  const bytes = wavToMp3(wavBytesOf(wavRel));
  saveMp3(audioId, versionId, bytes);
  return bytes;
}
