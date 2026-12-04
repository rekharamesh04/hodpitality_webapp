import { TARGET_RATE, downsample, floatTo16BitPcm, level } from './ai-notes';

/**
 * Records the microphone as 16 kHz, 16-bit, mono PCM — the format Amazon Connect Health takes —
 * entirely in the browser. Nothing is sent anywhere until stop() hands the audio back.
 *
 * ScriptProcessorNode is deprecated, but it works in every browser without loading a worklet
 * module (which this site's Content-Security-Policy would also have to allow).
 */
export class PcmRecorder {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: ScriptProcessorNode | null = null;
  private chunks: Int16Array[] = [];
  private samples = 0;
  /** Latest loudness 0..1. */
  level = 0;

  async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot record audio.');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.ctx = new AudioContext();
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.node = this.ctx.createScriptProcessor(4096, 1, 1);
    const rate = this.ctx.sampleRate;
    this.node.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      this.level = level(input);
      const pcm = floatTo16BitPcm(downsample(input, rate, TARGET_RATE));
      this.chunks.push(pcm);
      this.samples += pcm.length;
    };
    this.source.connect(this.node);
    // The node only runs while connected to an output; it writes silence there.
    this.node.connect(this.ctx.destination);
  }

  get seconds(): number {
    return this.samples / TARGET_RATE;
  }

  /** Stop and return the audio as raw PCM bytes. */
  async stop(): Promise<Blob> {
    const parts = this.chunks;
    this.release();
    return new Blob(parts.map((c) => c.buffer as ArrayBuffer), { type: 'application/octet-stream' });
  }

  /** Stop and throw the audio away. */
  cancel(): void {
    this.release();
  }

  private release() {
    if (this.node) this.node.onaudioprocess = null;
    try { this.source?.disconnect(); } catch { /* already disconnected */ }
    try { this.node?.disconnect(); } catch { /* already disconnected */ }
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => undefined);
    this.stream = null;
    this.ctx = null;
    this.source = null;
    this.node = null;
    this.chunks = [];
    this.samples = 0;
    this.level = 0;
  }
}
