export class Player {
  constructor(paint, notice) {
    this.paint = paint;
    this.notice = notice;
    this.position = 0;
    this.generation = 0;
    this.volume = 0.82;
  }
  async decode(bytes) {
    if (!this.context) {
      this.context = new AudioContext({ sampleRate: 16000 });
      this.gain = this.context.createGain();
      this.gain.gain.value = this.volume;
      this.gain.connect(this.context.destination);
    }
    try {
      return await this.context.decodeAudioData(bytes.slice(0));
    } catch {
      throw Error(
        "Unable to decode this file. Try a WAV or MP3 with a supported audio track.",
      );
    }
  }
  bind(buffer) {
    this.pause();
    this.buffer = buffer;
    this.position = 0;
    this.bounds = null;
  }
  get now() {
    return this.source
      ? Math.min(
          this.stopTime,
          this.position + 1000 * (this.context.currentTime - this.origin),
        )
      : this.position;
  }
  setVolume(v) {
    this.volume = v;
    if (this.gain)
      this.gain.gain.setTargetAtTime(v, this.context.currentTime, 0.012);
  }
  pause() {
    this.generation++;
    if (this.source) {
      this.position = this.now;
      this.source.onended = null;
      this.source.stop();
      this.source.disconnect();
      this.source = null;
    }
    cancelAnimationFrame(this.tick);
    this.notice(false);
  }
  seek(ms) {
    const restart = !!this.source;
    if (restart) this.pause();
    this.position = Math.max(
      0,
      Math.min(Math.round(this.buffer.duration * 1000), ms),
    );
    this.paint(this.position);
    if (restart) this.play();
  }
  async play() {
    if (!this.buffer) return;
    if (this.source) return this.pause();
    const token = ++this.generation;
    await this.context.resume();
    if (token !== this.generation) return;
    const [start, end] = this.bounds || [0, this.buffer.duration * 1000];
    if (this.position < start || this.position >= end - 10)
      this.position = start;
    const source = this.context.createBufferSource();
    this.source = source;
    source.buffer = this.buffer;
    source.connect(this.gain);
    this.origin = this.context.currentTime;
    this.stopTime = end;
    source.onended = () => {
      if (token !== this.generation) return;
      source.disconnect();
      this.source = null;
      cancelAnimationFrame(this.tick);
      this.position = this.bounds ? start : end;
      this.paint(this.position);
      if (this.bounds) this.play();
      else this.notice(false);
    };
    source.start(0, this.position / 1000, (end - this.position) / 1000);
    const step = () => {
      this.paint(this.now);
      this.tick = requestAnimationFrame(step);
    };
    step();
    this.notice(true);
  }
}
