// Procedural studio beat synthesizer producing stereo 16-bit PCM WAV buffers
// and multi-track stem ZIP archives for beat previews and verified deliveries.

export interface BeatAudioSpec {
  id: string;
  title: string;
  genre: string;
  bpm: number;
  musicalKey: string;
  durationSec?: number;
}

const NOTE_FREQS: Record<string, number> = {
  C: 65.41,
  'C#': 69.30,
  Db: 69.30,
  D: 73.42,
  'D#': 77.78,
  Eb: 77.78,
  E: 82.41,
  F: 87.31,
  'F#': 92.50,
  Gb: 92.50,
  G: 98.00,
  'G#': 103.83,
  Ab: 103.83,
  A: 110.00,
  'A#': 116.54,
  Bb: 116.54,
  B: 123.47,
};

function parseRootFreq(musicalKey: string): number {
  const token = musicalKey.trim().split(/\s+/)[0] || 'C';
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

function buildWavBuffer(left: Float32Array, right: Float32Array, sampleRate: number): Buffer {
  const numSamples = left.length;
  const numChannels = 2;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = numSamples * blockAlign;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buffer.writeInt16LE(Math.round(l * 32767), offset);
    buffer.writeInt16LE(Math.round(r * 32767), offset + 2);
    offset += 4;
  }

  return buffer;
}

export type StemLayer = 'full' | 'drums' | 'bass808' | 'melody';

export function synthesizeBeatWav(spec: BeatAudioSpec, layer: StemLayer = 'full', maxSeconds = 24): Buffer {
  const sampleRate = 22050;
  const duration = Math.min(maxSeconds, Math.max(12, spec.durationSec || 24));
  const totalSamples = Math.floor(sampleRate * duration);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const bpm = Math.max(60, Math.min(200, spec.bpm || 140));
  const beatSec = 60 / bpm;
  const stepSec = beatSec / 4; // 16th-note grid
  const rootFreq = parseRootFreq(spec.musicalKey);
  const isMinor = !spec.musicalKey.toLowerCase().includes('maj');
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

  // Synthesize step-by-step for punchy, authentic rhythmic grooves
  for (let step = 0; step < totalSteps; step++) {
    const stepInBar = step % 16;
    const barIdx = Math.floor(step / 16);
    const startSample = Math.floor(step * stepSec * sampleRate);

    // 1. Drums Layer (Kick, Snare/Clap, Hi-Hats)
    if (layer === 'full' || layer === 'drums') {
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
        : isAfro
          ? stepInBar === 4 || stepInBar === 12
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

      // Hi-hat rolls (trap/drill) or shakers (afrobeat)
      const hatHit = isAfro
        ? stepInBar % 2 === 0 || stepInBar === 7 || stepInBar === 15
        : isBoomBap
          ? stepInBar % 2 === 0
          : stepInBar % 2 === 0 || (barIdx % 2 === 1 && (stepInBar === 11 || stepInBar === 13 || stepInBar === 15));

      if (hatHit) {
        const isRoll = !isAfro && !isBoomBap && barIdx % 2 === 1 && stepInBar >= 12;
        const subHits = isRoll ? 2 : 1;
        for (let sub = 0; sub < subHits; sub++) {
          const subStart = startSample + Math.floor((sub * stepSec * 0.5) * sampleRate);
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
    }

    // 2. 808 Sub Bass Layer
    if (layer === 'full' || layer === 'bass808') {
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
          const glide = isDrill ? baseBassFreq + (glideTarget - baseBassFreq) * Math.min(1, t * 4) : baseBassFreq;
          const env = Math.exp(-t * 4.2);
          const sub = Math.tanh(Math.sin(2 * Math.PI * glide * t) * 1.7) * env * 0.45;
          left[startSample + i] += sub;
          right[startSample + i] += sub;
        }
      }
    }

    // 3. Melody / Chord Synth Layer
    if (layer === 'full' || layer === 'melody') {
      const melHit = isRnb || isBoomBap ? stepInBar % 4 === 0 : stepInBar % 2 === 0;
      if (melHit) {
        const noteFreq = melodyNotes[stepInBar];
        const noteLen = Math.min(Math.floor((isRnb ? 0.65 : 0.35) * sampleRate), totalSamples - startSample);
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
  }

  // Smooth fade-in and fade-out + soft limiter
  const fadeSamples = Math.min(Math.floor(0.35 * sampleRate), Math.floor(totalSamples / 4));
  for (let i = 0; i < totalSamples; i++) {
    let gain = 1;
    if (i < fadeSamples) gain = i / fadeSamples;
    else if (i > totalSamples - fadeSamples) gain = (totalSamples - i) / fadeSamples;
    left[i] = Math.tanh(left[i] * gain * 0.92);
    right[i] = Math.tanh(right[i] * gain * 0.92);
  }

  return buildWavBuffer(left, right, sampleRate);
}

// Minimal, standards-compliant ZIP builder (stored uncompressed entries with real CRC-32)
// so multi-track Trackout STEM downloads deliver a genuine, extractable .zip archive.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZipArchive(entries: { name: string; data: Buffer }[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(size, 18);
    localHeader.writeUInt32LE(size, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    localParts.push(localHeader, entry.data);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(size, 20);
    centralHeader.writeUInt32LE(size, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}
