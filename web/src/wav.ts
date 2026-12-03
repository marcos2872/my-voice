// WAV 16-bit mono: decodifica (fallback de stream) e empacota o PCM tocado.
// Fica separado de api.ts para poder ser testado fora do navegador.

export const int16 = (bytes: Uint8Array, into: Int16Array) => {
  for (let i = 0; i < into.length; i++) {
    const b = i * 2;
    into[i] = (bytes[b] | (bytes[b + 1] << 8)) << 16 >> 16;
  }
  return into;
};

export const isRiff = (bytes: Uint8Array) =>
  bytes.length > 11 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;

/** Extrai o primeiro bloco PCM de um WAV (fallback quando o motor manda WAV no SSE). */
export const pcmFromWav = (bytes: Uint8Array): Int16Array | null => {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 12;
  while (p + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
    const size = dv.getUint32(p + 4, true);
    if (id === "data") {
      // o tamanho declarado mente em WAV de stream (0 ou 0xFFFFFFFF): usa o que veio
      const avail = bytes.length - (p + 8);
      const n = Math.min(size || avail, avail) & ~1;
      return n > 0 ? int16(bytes.subarray(p + 8, p + 8 + n), new Int16Array(n / 2)) : null;
    }
    p += 8 + size + (size & 1);
  }
  return null;
};

/** sample rate declarado no bloco fmt (0 se não achar) */
export const sampleRateOf = (bytes: Uint8Array): number => {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 12;
  while (p + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
    const size = dv.getUint32(p + 4, true);
    if (id === "fmt ") return dv.getUint32(p + 12, true);
    p += 8 + size + (size & 1);
  }
  return 0;
};

export function encodeWav(chunks: Int16Array[], sampleRate: number): Blob {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const buffer = new ArrayBuffer(44 + total * 2);
  const dv = new DataView(buffer);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  dv.setUint32(4, 36 + total * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  str(36, "data");
  dv.setUint32(40, total * 2, true);
  let o = 44;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i++, o += 2) dv.setInt16(o, c[i], true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}
