// Player global: um <audio> só, fila, e a fita — a waveform real do que está tocando.

import { api } from "./store";
import { h } from "./ui";

export type Track = {
  audioId: string;
  title: string;
  sub?: string;
  versionId?: string;
  queue?: Track[];
};

const PEAKS = 700;
const peaksCache = new Map<string, number[]>();
const fmt = (s: number) => {
  if (!Number.isFinite(s) || s < 0) s = 0;
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
};

let audio: HTMLAudioElement | null = null;
let label: HTMLElement | null = null;
let sub: HTMLElement | null = null;
let toggle: HTMLButtonElement | null = null;
let wave: HTMLCanvasElement | null = null;
let seek: HTMLInputElement | null = null;
let now: HTMLElement | null = null;
let total: HTMLElement | null = null;
let volBtn: HTMLButtonElement | null = null;
let volRange: HTMLInputElement | null = null;
let lastVolume = 1;
let queue: Track[] = [];
let index = 0;
let current: Track | null = null;
let peaks: number[] | null = null;
let waveUrl = "";
let dragging = false;

function colors() {
  const css = getComputedStyle(document.documentElement);
  return {
    accent: css.getPropertyValue("--accent").trim() || "#e7ae63",
    line: css.getPropertyValue("--line-2").trim() || "#463d2f",
  };
}

/** desenha a fita: picos reais quando já decodificados, barra fina enquanto não */
function draw() {
  if (!wave) return;
  const ctx = wave.getContext("2d");
  if (!ctx) return;
  const w = wave.clientWidth || 1;
  const hgt = 30;
  const dpr = window.devicePixelRatio || 1;
  if (wave.width !== Math.round(w * dpr) || wave.height !== Math.round(hgt * dpr)) {
    wave.width = Math.round(w * dpr);
    wave.height = Math.round(hgt * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, hgt);
  const { accent, line } = colors();
  const dur = audio?.duration ?? 0;
  const progress = dur ? (audio?.currentTime ?? 0) / dur : 0;
  const mid = hgt / 2;

  if (!peaks) {
    ctx.fillStyle = line;
    ctx.fillRect(0, mid - 1, w, 2);
    ctx.fillStyle = accent;
    ctx.fillRect(0, mid - 1, w * progress, 2);
    return;
  }

  const bar = 2;
  const step = 4;
  const cols = Math.max(1, Math.floor(w / step));
  for (let i = 0; i < cols; i++) {
    const from = Math.floor((i / cols) * peaks.length);
    const to = Math.max(from + 1, Math.floor(((i + 1) / cols) * peaks.length));
    let amp = 0;
    for (let j = from; j < to; j++) amp = Math.max(amp, peaks[j]);
    const bh = Math.max(2, Math.round(amp * (hgt - 4)));
    ctx.fillStyle = (i + 0.5) / cols <= progress ? accent : line;
    ctx.fillRect(i * step + 1, mid - bh / 2, bar, bh);
  }
}

async function loadPeaks(url: string) {
  try {
    const cached = peaksCache.get(url);
    if (cached) {
      if (url === waveUrl) {
        peaks = cached;
        draw();
      }
      return;
    }
    const res = await fetch(url);
    if (!res.ok) return;
    const buf = await res.arrayBuffer();
    const ctx = new AudioContext();
    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(buf);
    } finally {
      void ctx.close();
    }
    const data = decoded.getChannelData(0);
    const size = Math.max(1, Math.floor(data.length / PEAKS));
    const out = new Array<number>(PEAKS).fill(0);
    for (let i = 0; i < PEAKS; i++) {
      const start = i * size;
      const end = Math.min(data.length, start + size);
      let max = 0;
      for (let j = start; j < end; j++) {
        const v = Math.abs(data[j]);
        if (v > max) max = v;
      }
      out[i] = max;
    }
    peaksCache.set(url, out);
    if (url === waveUrl) {
      peaks = out;
      draw();
    }
  } catch {
    // sem waveform: a fita continua como barra de progresso
  }
}

function paintTransport() {
  if (!toggle || !audio) return;
  const playing = !audio.paused && !!audio.currentSrc;
  toggle.textContent = playing ? "❚❚" : "▶";
  toggle.dataset.playing = playing ? "1" : "0";
  toggle.setAttribute("aria-label", playing ? "pausar" : "reproduzir");
}

function tick() {
  if (!audio) return;
  if (now) now.textContent = fmt(audio.currentTime);
  if (total) total.textContent = fmt(audio.duration);
  if (seek) {
    seek.max = String(Number.isFinite(audio.duration) ? audio.duration : 0);
    if (!dragging) seek.value = String(audio.currentTime);
  }
  draw();
}

function paintVolume() {
  if (!audio || !volBtn || !volRange) return;
  const muted = audio.muted || audio.volume === 0;
  volBtn.textContent = muted ? "mudo" : "som";
  volBtn.setAttribute("aria-pressed", String(muted));
  volRange.value = String(muted ? 0 : audio.volume);
}

function ensure() {
  if (audio) return;
  const bar = document.getElementById("player-bar");
  if (!bar) return;

  audio = h("audio", { preload: "metadata" }) as HTMLAudioElement;
  audio.hidden = true;
  label = h("div", { class: "playing" });
  sub = h("div", { class: "player-sub" });
  toggle = h("button", { type: "button", class: "transport", "aria-label": "reproduzir" }, "▶") as HTMLButtonElement;
  wave = h("canvas", { "aria-hidden": "true" }) as HTMLCanvasElement;
  seek = h("input", {
    type: "range",
    min: "0",
    max: "0",
    step: "0.01",
    value: "0",
    disabled: true,
    "aria-label": "posição do áudio",
    oninput: (e: Event) => {
      if (!audio) return;
      dragging = true;
      audio.currentTime = Number((e.target as HTMLInputElement).value);
      tick();
    },
    onchange: () => {
      dragging = false;
    },
  }) as HTMLInputElement;
  now = h("span", { text: "0:00" });
  total = h("span", { text: "0:00" });
  volBtn = h("button", { type: "button", class: "ghost", "aria-pressed": "false", title: "som" }, "som") as HTMLButtonElement;
  volRange = h("input", {
    type: "range",
    min: "0",
    max: "1",
    step: "0.05",
    value: "1",
    "aria-label": "volume",
    oninput: (e: Event) => {
      if (!audio || !volRange) return;
      audio.muted = false;
      audio.volume = Number((e.target as HTMLInputElement).value);
      if (audio.volume > 0) lastVolume = audio.volume;
      paintVolume();
    },
  }) as HTMLInputElement;

  bar.append(
    audio,
    h(
      "div",
      { class: "player-inner" },
      toggle,
      h("div", { class: "player-label" }, label, sub),
      h("div", { class: "tape" }, h("div", { class: "tape-wave" }, wave, seek), h("div", { class: "tape-times" }, now, total)),
      h(
        "div",
        { class: "player-nav" },
        h("div", { class: "player-volume" }, volBtn, volRange),
        h("button", { type: "button", class: "icon", title: "anterior", "aria-label": "anterior", onclick: () => step(-1) }, "⏮"),
        h("button", { type: "button", class: "icon", title: "próximo", "aria-label": "próximo", onclick: () => step(1) }, "⏭"),
      ),
    ),
  );

  toggle.addEventListener("click", () => {
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => undefined);
    else audio.pause();
  });
  volBtn.addEventListener("click", () => {
    if (!audio) return;
    const muted = audio.muted || audio.volume === 0;
    audio.muted = !muted;
    if (!audio.muted && audio.volume === 0) audio.volume = lastVolume || 1;
    paintVolume();
  });
  audio.volume = lastVolume;
  paintVolume();
  audio.addEventListener("loadedmetadata", () => {
    if (seek) seek.disabled = false;
    tick();
  });
  for (const event of ["play", "pause", "ended"]) audio.addEventListener(event, paintTransport);
  for (const event of ["timeupdate", "durationchange", "loadedmetadata", "seeked"]) audio.addEventListener(event, tick);
  audio.addEventListener("ended", () => {
    if (queue.length > 1) step(1);
  });
  new ResizeObserver(() => draw()).observe(wave);
}

function load(track: Track) {
  if (!audio) return;
  current = track;
  waveUrl = api.audios.wavUrl(track.audioId, track.versionId);
  peaks = peaksCache.get(waveUrl) ?? null;
  if (label) label.textContent = track.title;
  if (sub) sub.textContent = track.sub ?? "";
  if (now) now.textContent = "0:00";
  if (total) total.textContent = "0:00";
  if (seek) seek.disabled = true;
  audio.src = waveUrl;
  const bar = document.getElementById("player-bar");
  if (bar) bar.hidden = false;
  draw();
  void audio.play().catch(() => undefined);
  void loadPeaks(waveUrl);
}

export function play(track: Track) {
  ensure();
  queue = track.queue?.length ? track.queue : [track];
  index = Math.max(0, queue.findIndex((t) => t.audioId === track.audioId && t.versionId === track.versionId));
  load(track);
}

export function playUrl(url: string, title: string, subtitle?: string, queueList: Track[] = []) {
  ensure();
  if (!audio) return;
  current = null;
  queue = queueList;
  index = 0;
  waveUrl = url;
  peaks = peaksCache.get(url) ?? null;
  if (label) label.textContent = title;
  if (sub) sub.textContent = subtitle ?? "";
  if (now) now.textContent = "0:00";
  if (total) total.textContent = "0:00";
  if (seek) seek.disabled = true;
  audio.src = url;
  const bar = document.getElementById("player-bar");
  if (bar) bar.hidden = false;
  draw();
  void audio.play().catch(() => undefined);
  void loadPeaks(url);
}

export function step(direction: number) {
  if (!queue.length) return;
  index = (index + direction + queue.length) % queue.length;
  load(queue[index]);
}

export const currentTrack = () => current;
