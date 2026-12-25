import { addDeepgramVocabulary, DEEPGRAM_LANGUAGE } from "../shared/transcription";

/** Same query parameters as the desktop `openDeepgram` in `src/main/deepgram.ts`. */
export function buildDeepgramUrl(sampleRate: number): string {
  const pairs: string[] = [];
  const params = {
    append(name: string, value: string): void {
      pairs.push(`${encodeURIComponent(name)}=${encodeURIComponent(value)}`);
    },
  } as unknown as URLSearchParams;

  params.append("model", "nova-3");
  params.append("language", DEEPGRAM_LANGUAGE);
  params.append("encoding", "linear16");
  params.append("sample_rate", String(sampleRate));
  params.append("channels", "1");
  params.append("interim_results", "true");
  params.append("smart_format", "true");
  params.append("vad_events", "true");
  params.append("utterance_end_ms", "1000");
  params.append("endpointing", "300");
  addDeepgramVocabulary(params);

  return `wss://api.deepgram.com/v1/listen?${pairs.join("&")}`;
}
