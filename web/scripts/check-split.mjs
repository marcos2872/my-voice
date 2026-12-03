// Confere a divisão de texto longo em trechos: npm test
import assert from "node:assert/strict";
import { splitText } from "../src/split.ts";

assert.deepEqual(splitText(""), [], "vazio não gera trecho");
assert.deepEqual(splitText("  oi  "), ["oi"]);

const short = "Uma frase curta.";
assert.deepEqual(splitText(short, 600), [short], "texto curto não divide");

// 3 frases de 100 chars: deve cortar em fim de frase, nunca no meio de palavra
const sentence = `${"a".repeat(98)}.`;
const long = [sentence, sentence, sentence, sentence].join(" ");
const parts = splitText(long, 250);
assert.ok(parts.length > 1);
for (const part of parts) {
  assert.ok(part.length <= 250, `trecho de ${part.length} chars`);
  assert.notEqual(part.at(-1), " ", "sem espaço sobrando");
}
assert.equal(parts.join(" ").replace(/\s+/g, " "), long.replace(/\s+/g, " "), "nada perdido na divisão");
assert.ok(parts.every((p) => p.endsWith(".")), "cortou em fim de frase");

// sem pontuação: cai no espaço mais próximo
const noPunct = Array.from({ length: 40 }, (_, i) => `palavra${i}`).join(" ");
const words = splitText(noPunct, 60);
assert.ok(words.length > 1);
assert.ok(words.every((p) => p.length <= 60 && !p.startsWith(" ") && !p.endsWith(" ")));
assert.equal(words.join(" "), noPunct);

console.log(`split ok: ${parts.length} trechos com pontuação, ${words.length} sem pontuação`);
