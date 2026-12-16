// Regroupe les échantillons par blocs de ~0,25 s et les convertit en 16 bits.
registerProcessor('pcm', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Int16Array(4096); this.n = 0; }
  process([input]) {
    const ch = input[0];
    if (ch) for (const v of ch) {
      this.buf[this.n++] = Math.max(-1, Math.min(1, v)) * 32767;
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; }
    }
    return true;
  }
});
