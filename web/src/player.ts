// Player global: um <audio> só, fila/prev-next e o rótulo do que está tocando.

import { api } from "./store";
import { h } from "./ui";

export type Track = {
  audioId: string;
  title: string;
  sub?: string;
  versionId?: string;
  queue?: Track[];
};

let audio: HTMLAudioElement | null = null;
let label: HTMLElement | null = null;
let queue: Track[] = [];
let index = 0;
let current: Track | null = null;

function ensure() {
  if (audio) return;
  const bar = document.getElementById("player-bar");
  if (!bar) return;
  audio = h("audio", { controls: true, preload: "none" }) as HTMLAudioElement;
  label = h("div", { class: "playing" });
  bar.append(
    h(
      "div",
      { class: "player-inner" },
      h("div", { class: "player-label" }, h("span", { class: "eyebrow", text: "reproduzindo" }), label),
      audio,
      h(
        "div",
        { class: "player-nav" },
        h("button", { type: "button", class: "icon", title: "anterior", onclick: () => step(-1) }, "⏮"),
        h("button", { type: "button", class: "icon", title: "próximo", onclick: () => step(1) }, "⏭"),
      ),
    ),
  );
  audio.addEventListener("ended", () => {
    if (queue.length > 1) step(1);
  });
}

function load(track: Track) {
  if (!audio || !label || !track) return;
  current = track;
  audio.src = api.audios.wavUrl(track.audioId, track.versionId);
  label.textContent = track.title;
  const bar = document.getElementById("player-bar");
  if (bar) bar.hidden = false;
  void audio.play().catch(() => {
    // autoplay bloqueado: fica carregado, o usuário dá play
  });
}

export function play(track: Track) {
  ensure();
  queue = track.queue?.length ? track.queue : [track];
  index = Math.max(0, queue.findIndex((t) => t.audioId === track.audioId && t.versionId === track.versionId));
  load(track);
}

export function playUrl(url: string, title: string, sub?: string, queueList: Track[] = []) {
  ensure();
  if (!audio) return;
  queue = queueList;
  index = 0;
  audio.src = url;
  if (label) label.textContent = sub ? `${title} · ${sub}` : title;
  const bar = document.getElementById("player-bar");
  if (bar) bar.hidden = false;
  void audio.play().catch(() => undefined);
}

export function step(direction: number) {
  if (!queue.length) return;
  index = (index + direction + queue.length) % queue.length;
  load(queue[index]);
}

export const currentTrack = () => current;
