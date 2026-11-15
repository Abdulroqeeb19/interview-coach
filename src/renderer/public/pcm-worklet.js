// Runs on the audio thread: mixes to mono, converts to Int16 and posts 100 ms chunks.
class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunk = new Int16Array(Math.round(sampleRate / 10));
    this.offset = 0;
  }

  process(inputs) {
    const channels = inputs[0];
    if (!channels || channels.length === 0 || !channels[0]) return true;

    const frames = channels[0].length;
    for (let i = 0; i < frames; i += 1) {
      let mixed = 0;
      for (let channel = 0; channel < channels.length; channel += 1) {
        mixed += channels[channel][i] ?? 0;
      }
      const sample = Math.max(-1, Math.min(1, mixed / channels.length));
      this.chunk[this.offset] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      this.offset += 1;
      if (this.offset === this.chunk.length) {
        this.port.postMessage(this.chunk.buffer.slice(0));
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor("pcm-capture", PcmCapture);
