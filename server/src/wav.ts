// WAV 16-bit mono: ler, escrever e emendar trechos (concatenação do multi-falante).

export type WavData = { sampleRate: number; pcm: Int16Array };

export function parseWav(buf: Buffer): WavData {
  if (buf.length < 12 || buf.toString("ascii", 0, 4) !== "RIFF") throw new Error("não é um WAV");
  let p = 12;
  let format = 0;
  let channels = 0;
  let bits = 0;
  let sampleRate = 0;
  let dataOff = -1;
  let dataLen = 0;

  while (p + 8 <= buf.length) {
    const id = buf.toString("ascii", p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === "fmt ") {
      format = buf.readUInt16LE(p + 8);
      channels = buf.readUInt16LE(p + 10);
      sampleRate = buf.readUInt32LE(p + 12);
      bits = buf.readUInt16LE(p + 22);
    } else if (id === "data") {
      dataOff = p + 8;
      // WAV de stream declara 0 ou 0xFFFFFFFF: usa o que veio
      dataLen = Math.min(size || buf.length - dataOff, buf.length - dataOff);
      break;
    }
    p += 8 + size + (size & 1);
  }

  if (dataOff < 0) throw new Error("WAV sem bloco de dados");
  if (format !== 1 || bits !== 16) throw new Error(`WAV ${format}/${bits}bits não suportado (pcm 16)`);
  if (channels !== 1) throw new Error(`WAV com ${channels} canais não suportado (mono)`);

  const n = dataLen & ~1;
  const pcm = new Int16Array(n / 2);
  for (let i = 0; i < pcm.length; i++) pcm[i] = buf.readInt16LE(dataOff + i * 2);
  return { sampleRate, pcm };
}

export function encodeWav(pcm: Int16Array, sampleRate: number): Buffer {
  const buf = Buffer.alloc(44 + pcm.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + pcm.length * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) buf.writeInt16LE(pcm[i], 44 + i * 2);
  return buf;
}

export const silence = (ms: number, sampleRate: number) =>
  new Int16Array(Math.max(0, Math.round((ms / 1000) * sampleRate)));

export const durationMs = (pcm: Int16Array, sampleRate: number) =>
  Math.round((pcm.length / sampleRate) * 1000);

export function concat(parts: Int16Array[]): Int16Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Int16Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
