// Browser-native beat audio synthesizer & web URL resolver so previews and downloads
// play reliably on static web hosting (e.g. Netlify) as well as full-stack servers.

import { Beat } from '../types';

export interface ClientBeatAudioSpec {
  id: string;
  title?: string;
  genre: string;
  bpm: number;
  musicalKey: string;
  durationSec?: number;
}

const NOTE_FREQS: Record<string, number> = {
  C: 65.41,
  'C#': 69.3,
  Db: 69.3,
  D: 73.42,
  'D#': 77.78,
  Eb: 77.78,
  E: 82.41,
  F: 87.31,
  'F#': 92.5,
  Gb: 92.5,
  G: 98.0,
  'G#': 103.83,
  Ab: 103.83,
  A: 110.0,
  'A#': 116.54,
  Bb: 116.54,
  B: 123.47,
};

function parseRootFreq(musicalKey: string): number {
  const token = (musicalKey || 'C').trim().split(/\s+/)[0] || 'C';
  return NOTE_FREQS[token] || 65.41;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number) {
  let s = seed || 123456789;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function buildWavBlob(left: Float32Array, right: Float32Array, sampleRate: number): Blob {
  const numSamples = left.length;
  const numChannels = 2;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = numSamples * blockAlign;
  const arrayBuf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuf);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, Math.round(l * 32767), true);
    view.setInt16(offset + 2, Math.round(r * 32767), true);
    offset += 4;
  }

  return new Blob([arrayBuf], { type: 'audio/wav' });
}

export function synthesizeBeatWavBlob(
  spec: ClientBeatAudioSpec,
  maxSeconds = 30
): Blob {
  const sampleRate = 22050;
  const duration = Math.min(maxSeconds, Math.max(12, spec.durationSec || maxSeconds));
  const totalSamples = Math.floor(sampleRate * duration);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const bpm = Math.max(60, Math.min(200, spec.bpm || 140));
  const beatSec = 60 / bpm;
  const stepSec = beatSec / 4;
  const rootFreq = parseRootFreq(spec.musicalKey);
  const isMinor = !(spec.musicalKey || '').toLowerCase().includes('maj');
  const scale = isMinor ? [0, 2, 3, 5, 7, 8, 10, 12] : [0, 2, 4, 5, 7, 9, 11, 12];
  const rng = createRng(hashSeed(`${spec.id}-${spec.genre}-${spec.bpm}`));

  const genre = spec.genre;
  const isDrill = genre === 'Drill';
  const isAfro = genre === 'Afrobeat';
  const isBoomBap = genre === 'Boom Bap';
  const isRnb = genre === 'R&B';

  const totalSteps = Math.floor(duration / stepSec);
  const melodyNotes: number[] = [];
  for (let s = 0; s < 16; s++) {
    const degree = scale[Math.floor(rng() * scale.length)];
    const octave = rng() > 0.55 ? 2 : 1;
    melodyNotes.push(rootFreq * 4 * Math.pow(2, degree / 12) * octave);
  }

  for (let step = 0; step < totalSteps; step++) {
    const stepInBar = step % 16;
    const barIdx = Math.floor(step / 16);
    const startSample = Math.floor(step * stepSec * sampleRate);

    // 1. Drums Layer
    const hasKick = isAfro
      ? stepInBar === 0 || stepInBar === 6 || stepInBar === 10
      : isDrill
        ? stepInBar === 0 || stepInBar === 11 || (barIdx % 2 === 1 && stepInBar === 14)
        : isBoomBap
          ? stepInBar === 0 || stepInBar === 7 || stepInBar === 10
          : stepInBar === 0 || stepInBar === 6 || stepInBar === 10 || (barIdx % 2 === 1 && stepInBar === 14);

    if (hasKick) {
      const len = Math.min(Math.floor(0.22 * sampleRate), totalSamples - startSample);
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const f = 145 * Math.exp(-t * 28) + 42;
        const env = Math.exp(-t * 14);
        const sample = Math.tanh(Math.sin(2 * Math.PI * f * t) * 2.1) * env * 0.58;
        left[startSample + i] += sample;
        right[startSample + i] += sample;
      }
    }

    const hasSnare = isDrill
      ? stepInBar === 4 || stepInBar === 12 || stepInBar === 15
      : stepInBar === 4 || stepInBar === 12;

    if (hasSnare && !(isDrill && stepInBar === 15 && barIdx % 2 === 0)) {
      const len = Math.min(Math.floor(0.16 * sampleRate), totalSamples - startSample);
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const noise = (rng() * 2 - 1) * Math.exp(-t * 24);
        const body = Math.sin(2 * Math.PI * 195 * t) * Math.exp(-t * 30);
        const s = (noise * 0.65 + body * 0.35) * 0.42;
        left[startSample + i] += s * 0.96;
        right[startSample + i] += s * 1.04;
      }
    }

    const hatHit = isAfro
      ? stepInBar % 2 === 0 || stepInBar === 7 || stepInBar === 15
      : isBoomBap
        ? stepInBar % 2 === 0
        : stepInBar % 2 === 0 || (barIdx % 2 === 1 && (stepInBar === 11 || stepInBar === 13 || stepInBar === 15));

    if (hatHit) {
      const isRoll = !isAfro && !isBoomBap && barIdx % 2 === 1 && stepInBar >= 12;
      const subHits = isRoll ? 2 : 1;
      for (let sub = 0; sub < subHits; sub++) {
        const subStart = startSample + Math.floor(sub * stepSec * 0.5 * sampleRate);
        const len = Math.min(Math.floor(0.055 * sampleRate), totalSamples - subStart);
        for (let i = 0; i < len; i++) {
          const t = i / sampleRate;
          const n = (rng() * 2 - 1) * Math.exp(-t * (isAfro ? 45 : 75));
          const pan = stepInBar % 4 === 0 ? 0.85 : 1.15;
          left[subStart + i] += n * 0.16 * pan;
          right[subStart + i] += n * 0.16 * (2 - pan);
        }
      }
    }

    // 2. 808 Sub Bass Layer
    const bassHit = isAfro
      ? stepInBar === 0 || stepInBar === 3 || stepInBar === 8 || stepInBar === 11
      : stepInBar === 0 || stepInBar === 6 || stepInBar === 10;

    if (bassHit) {
      const bassDur = isRnb ? 0.55 : 0.42;
      const len = Math.min(Math.floor(bassDur * sampleRate), totalSamples - startSample);
      const chordShift = barIdx % 4 === 2 ? scale[3] : barIdx % 4 === 3 ? scale[4] : 0;
      const baseBassFreq = rootFreq * Math.pow(2, chordShift / 12);
      const glideTarget = isDrill && stepInBar === 10 ? baseBassFreq * 1.5 : baseBassFreq;
      for (let i = 0; i < len; i++) {
        const t = i / sampleRate;
        const glide = isDrill
          ? baseBassFreq + (glideTarget - baseBassFreq) * Math.min(1, t * 4)
          : baseBassFreq;
        const env = Math.exp(-t * 4.2);
        const sub = Math.tanh(Math.sin(2 * Math.PI * glide * t) * 1.7) * env * 0.45;
        left[startSample + i] += sub;
        right[startSample + i] += sub;
      }
    }

    // 3. Melody / Chord Synth Layer
    const melHit = isRnb || isBoomBap ? stepInBar % 4 === 0 : stepInBar % 2 === 0;
    if (melHit) {
      const noteFreq = melodyNotes[stepInBar];
      const noteLen = Math.min(
        Math.floor((isRnb ? 0.65 : 0.35) * sampleRate),
        totalSamples - startSample
      );
      const spread = stepInBar % 4 === 0 ? 0.88 : 1.12;
      for (let i = 0; i < noteLen; i++) {
        const t = i / sampleRate;
        const attack = Math.min(1, t / 0.015);
        const decay = Math.exp(-t * (isRnb ? 3.5 : 7.5));
        const tone =
          Math.sin(2 * Math.PI * noteFreq * t) * 0.65 +
          Math.sin(2 * Math.PI * noteFreq * 1.5 * t) * 0.22 +
          Math.sin(2 * Math.PI * noteFreq * 2 * t) * 0.13;
        const val = tone * attack * decay * 0.22;
        left[startSample + i] += val * spread;
        right[startSample + i] += val * (2 - spread);
      }
    }
  }

  const fadeSamples = Math.min(Math.floor(0.35 * sampleRate), Math.floor(totalSamples / 4));
  for (let i = 0; i < totalSamples; i++) {
    let gain = 1;
    if (i < fadeSamples) gain = i / fadeSamples;
    else if (i > totalSamples - fadeSamples) gain = (totalSamples - i) / fadeSamples;
    left[i] = Math.tanh(left[i] * gain * 0.92);
    right[i] = Math.tanh(right[i] * gain * 0.92);
  }

  return buildWavBlob(left, right, sampleRate);
}

const blobUrlCache = new Map<string, string>();

export function getSynthesizedBeatBlobUrl(
  beat: Pick<Beat, 'id' | 'genre' | 'bpm' | 'musicalKey'>,
  maxSeconds = 30
): string {
  const key = `${beat.id}|${beat.genre}|${beat.bpm}|${beat.musicalKey}|${maxSeconds}`;
  const existing = blobUrlCache.get(key);
  if (existing) return existing;

  const blob = synthesizeBeatWavBlob(
    {
      id: beat.id,
      genre: beat.genre,
      bpm: beat.bpm,
      musicalKey: beat.musicalKey,
      durationSec: maxSeconds,
    },
    maxSeconds
  );
  const url = URL.createObjectURL(blob);
  blobUrlCache.set(key, url);
  return url;
}

export function normalizeWebAudioUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:audio/') ||
    trimmed.startsWith('firestore://media/')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    const host = parsed.hostname.toLowerCase();
    // Convert Dropbox share link to direct stream URL
    if (host.endsWith('dropbox.com')) {
      parsed.searchParams.delete('dl');
      parsed.searchParams.set('raw', '1');
      return parsed.toString();
    }
    // Convert Google Drive share link to direct media stream URL
    if (host === 'drive.google.com') {
      const match = /\/file\/d\/([a-zA-Z0-9_-]+)/.exec(parsed.pathname);
      if (match?.[1]) {
        return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(match[1])}`;
      }
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

let backendAudioAvailable: boolean | null = null;
let probeInFlight: Promise<boolean> | null = null;

export async function probeBackendAudioSupport(): Promise<boolean> {
  if (backendAudioAvailable !== null) return backendAudioAvailable;
  if (probeInFlight) return probeInFlight;

  probeInFlight = (async () => {
    try {
      const res = await fetch(
        '/api/audio/preview/probe-check?genre=Trap&bpm=140&key=C%20Minor',
        { method: 'HEAD' }
      );
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      backendAudioAvailable =
        res.ok && (ct.startsWith('audio/') || ct === 'application/octet-stream');
    } catch {
      backendAudioAvailable = false;
    } finally {
      probeInFlight = null;
    }
    return backendAudioAvailable;
  })();

  return probeInFlight;
}

export function hasUploadedAudioFile(
  beat: Pick<Beat, 'previewUrl'> & { mp3FileName?: string; wavFileName?: string }
): boolean {
  const raw = (beat.previewUrl || '').trim();
  if (
    /^https?:\/\//i.test(raw) ||
    raw.startsWith('blob:') ||
    raw.startsWith('data:audio/') ||
    raw.startsWith('firestore://media/')
  ) {
    return true;
  }
  if (raw.startsWith('/api/media/preview/')) {
    return true;
  }
  if (raw.includes('file=') || raw.includes('wavFile=')) {
    return true;
  }
  return Boolean(beat.mp3FileName || beat.wavFileName);
}

export function getInstantPlayableAudioUrl(
  beat: Pick<Beat, 'id' | 'genre' | 'bpm' | 'musicalKey' | 'previewUrl'> & {
    mp3FileName?: string;
    wavFileName?: string;
  }
): string {
  const raw = (beat.previewUrl || '').trim();
  if (raw.startsWith('blob:') || raw.startsWith('data:audio/')) {
    return raw;
  }
  if (/^https?:\/\//i.test(raw)) {
    return normalizeWebAudioUrl(raw) || getSynthesizedBeatBlobUrl(beat, 30);
  }
  if (raw.startsWith('/assets/') || raw.startsWith('/src/')) {
    return raw;
  }
  // If beat has a real uploaded MP3/WAV file on the server, always try it first unless backend is confirmed unavailable
  if (raw.startsWith('/api/') && (backendAudioAvailable === true || (backendAudioAvailable === null && hasUploadedAudioFile(beat)))) {
    return raw;
  }
  // Otherwise (static Netlify web hosting or synth catalog beat), synthesize real 30s studio WAV instantly
  return getSynthesizedBeatBlobUrl(beat, 30);
}

export async function verifyAudioRouteOrFallback(
  beat: Pick<Beat, 'id' | 'genre' | 'bpm' | 'musicalKey' | 'previewUrl'>
): Promise<string> {
  const raw = (beat.previewUrl || '').trim();
  if (!raw || raw.startsWith('blob:') || raw.startsWith('data:audio/')) {
    return raw || getSynthesizedBeatBlobUrl(beat, 30);
  }
  if (/^https?:\/\//i.test(raw)) {
    return normalizeWebAudioUrl(raw) || getSynthesizedBeatBlobUrl(beat, 30);
  }
  if (raw.startsWith('/api/')) {
    const hasBackend = await probeBackendAudioSupport();
    if (hasBackend) {
      return raw;
    }
  }
  return getSynthesizedBeatBlobUrl(beat, 30);
}
