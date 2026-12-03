// Toca PCM 16-bit mono conforme chega, agendando cada bloco no AudioContext.
export class PcmPlayer {
  private ctx: AudioContext;
  private next = 0;
  private sources = new Set<AudioBufferSourceNode>();
  stopped = false;
  startedAt = 0;
  firstAudioAt = 0;
  totalSeconds = 0;

  constructor(public sampleRate: number) {
    this.ctx = new AudioContext({ sampleRate });
  }

  get elapsed() {
    return this.startedAt ? performance.now() - this.startedAt : 0;
  }

  get firstAudioMs() {
    return this.firstAudioAt ? this.firstAudioAt - this.startedAt : 0;
  }

  push(pcm: Int16Array, sampleRate: number) {
    if (this.stopped) return;
    if (!this.startedAt) this.startedAt = performance.now();
    if (!this.firstAudioAt) this.firstAudioAt = performance.now();

    const buffer = this.ctx.createBuffer(1, pcm.length, sampleRate);
    const out = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] / 32768;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.ctx.destination);
    const at = Math.max(this.ctx.currentTime + 0.05, this.next);
    src.start(at);
    this.next = at + buffer.duration;
    this.totalSeconds += buffer.duration;
    this.sources.add(src);
    src.onended = () => this.sources.delete(src);
  }

  get playing() {
    return !this.stopped && this.ctx.currentTime < this.next;
  }

  get ctxSeconds() {
    return this.totalSeconds;
  }

  get remaining() {
    return Math.max(0, this.next - this.ctx.currentTime);
  }

  /** fecha o AudioContext quando o que já foi agendado termina de tocar */
  closeAfterPlayback() {
    const remaining = this.remaining;
    if (!remaining) {
      this.close();
      return;
    }
    setTimeout(() => this.close(), remaining * 1000 + 300);
  }

  close() {
    if (this.ctx.state === "closed") return;
    void this.ctx.close();
  }

  stop() {
    this.stopped = true;
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        // já parado
      }
    }
    this.sources.clear();
    this.close();
  }
}
