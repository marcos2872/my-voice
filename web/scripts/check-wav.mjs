// Confere o empacotador e o decodificador de WAV sem navegador: npm test
import assert from "node:assert/strict";
import { encodeWav, isRiff, pcmFromWav } from "../src/wav.ts";

const pcm = Int16Array.from([0, 1, -1, 32767, -32768, 12345]);
const blob = encodeWav([pcm.subarray(0, 3), pcm.subarray(3)], 24000);
const bytes = new Uint8Array(await blob.arrayBuffer());

assert.equal(blob.type, "audio/wav");
assert.equal(bytes.length, 44 + pcm.length * 2);
assert.ok(isRiff(bytes));
assert.deepEqual([...pcmFromWav(bytes)], [...pcm], "ida e volta do PCM");

// WAV de stream: o cabeçalho declara 0xFFFFFFFF e o buffer é curto
const lying = bytes.slice();
new DataView(lying.buffer).setUint32(40, 0xffffffff, true);
assert.deepEqual([...pcmFromWav(lying)], [...pcm], "tamanho mentiroso no data");

// corpo cortado: não inventa áudio
assert.equal(pcmFromWav(bytes.slice(0, 40)), null, "sem bloco data");

console.log(`wav ok: ${pcm.length} amostras, ${bytes.length} bytes`);
