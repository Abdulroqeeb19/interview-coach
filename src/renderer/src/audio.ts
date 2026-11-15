type ActiveCapture = {
  stream: MediaStream;
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode;
  mute: GainNode;
};

let active: ActiveCapture | null = null;

export async function startSystemAudio(): Promise<number> {
  stopSystemAudio();

  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
  const audioTrack = stream.getAudioTracks()[0];
  if (!audioTrack) {
    stream.getTracks().forEach((track) => track.stop());
    throw new DOMException("Windows returned no system audio track.", "NotFoundError");
  }
  stream.getVideoTracks().forEach((track) => track.stop());

  const context = new AudioContext({ sampleRate: 48_000 });
  try {
    const worklet = new URL("pcm-worklet.js", window.location.href).href;
    await context.audioWorklet.addModule(worklet);
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, "pcm-capture");
    const mute = context.createGain();
    mute.gain.value = 0;

    node.port.onmessage = (event: MessageEvent<ArrayBuffer>) => window.api.sendAudio(event.data);
    source.connect(node);
    node.connect(mute);
    mute.connect(context.destination);
    await context.resume();

    audioTrack.addEventListener("ended", () => window.api.captureEnded());
    active = { stream, context, source, node, mute };
    return context.sampleRate;
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    void context.close();
    throw error;
  }
}

export function stopSystemAudio(): void {
  if (!active) return;
  const { stream, context, source, node, mute } = active;
  active = null;
  node.port.onmessage = null;
  try {
    source.disconnect();
    node.disconnect();
    mute.disconnect();
  } catch {
    // Already disconnected.
  }
  stream.getTracks().forEach((track) => track.stop());
  void context.close();
}
