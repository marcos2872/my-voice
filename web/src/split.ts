// Divide texto longo em trechos que caibam no motor sem estourar memória,
// preferindo fim de frase e, na falta dele, espaço.

export function splitText(text: string, max = 600): string[] {
  const clean = text.trim();
  if (clean.length <= max) return clean ? [clean] : [];

  const parts: string[] = [];
  let rest = clean;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    let cut = Math.max(
      window.lastIndexOf(". "),
      window.lastIndexOf("! "),
      window.lastIndexOf("? "),
      window.lastIndexOf("; "),
    );
    if (cut < max * 0.45) cut = window.lastIndexOf(" ");
    if (cut <= 0) cut = max - 1;
    parts.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}
