// Browser-side 30-second preview clipper so full master MP3/WAV files are never
// exposed to the public storefront player or captured by download managers (FDM/IDM).

export const MAX_PREVIEW_SECONDS = 30;
const PREVIEW_SAMPLE_RATE = 22050;
const MAX_PASSTHROUGH_BYTES = 3 * 1024 * 1024;

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeStereoWav(left: Float32Array, right: Float32Array, sampleRate: number): Blob {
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

function createAudioContextInstance(): AudioContext {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) {
    throw new Error('Your browser does not support Web Audio preview trimming.');
  }
  return new Ctx();
}

export async function createTrimmedPreviewFile(
  file: File,
  maxSeconds = MAX_PREVIEW_SECONDS,
  options?: { allowPassthroughIfShort?: boolean }
): Promise<{ file: File; wasTrimmed: boolean; durationSec: number }> {
  const ctx = createAudioContextInstance();
  try {
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const fullDuration = decoded.duration;
    const allowPassthrough = options?.allowPassthroughIfShort !== false;

    if (
      allowPassthrough &&
      fullDuration <= maxSeconds + 0.5 &&
      file.size <= MAX_PASSTHROUGH_BYTES
    ) {
      return { file, wasTrimmed: false, durationSec: Math.min(fullDuration, maxSeconds) };
    }

    const clipDuration = Math.min(fullDuration, maxSeconds);
    const outLength = Math.max(1, Math.floor(clipDuration * PREVIEW_SAMPLE_RATE));
    const left = new Float32Array(outLength);
    const right = new Float32Array(outLength);

    const srcLeft = decoded.getChannelData(0);
    const srcRight = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : srcLeft;
    const srcRate = decoded.sampleRate;
    const ratio = srcRate / PREVIEW_SAMPLE_RATE;

    const fadeInSamples = Math.min(Math.floor(0.08 * PREVIEW_SAMPLE_RATE), Math.floor(outLength / 8));
    const fadeOutSamples = Math.min(Math.floor(2.5 * PREVIEW_SAMPLE_RATE), Math.floor(outLength / 3));

    for (let i = 0; i < outLength; i++) {
      const srcPos = i * ratio;
      const idx = Math.floor(srcPos);
      const frac = srcPos - idx;
      const nextIdx = Math.min(idx + 1, srcLeft.length - 1);
      const safeIdx = Math.min(idx, srcLeft.length - 1);

      let l = srcLeft[safeIdx] * (1 - frac) + srcLeft[nextIdx] * frac;
      let r = srcRight[safeIdx] * (1 - frac) + srcRight[nextIdx] * frac;

      if (i < fadeInSamples && fadeInSamples > 0) {
        const g = i / fadeInSamples;
        l *= g;
        r *= g;
      } else if (i > outLength - fadeOutSamples && fadeOutSamples > 0) {
        const g = (outLength - i) / fadeOutSamples;
        l *= g;
        r *= g;
      }

      left[i] = l;
      right[i] = r;
    }

    const wavBlob = encodeStereoWav(left, right, PREVIEW_SAMPLE_RATE);
    const baseName = (file.name || 'beat').replace(/\.[^.]+$/, '').slice(0, 60);
    const previewFile = new File([wavBlob], `${baseName}_30s_preview.wav`, {
      type: 'audio/wav',
    });
    return { file: previewFile, wasTrimmed: true, durationSec: clipDuration };
  } finally {
    ctx.close().catch(() => {});
  }
}

const PREVIEW_ENVELOPE_MAGIC = 0x54;

export function unmaskPreviewEnvelope(buf: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(buf);
  if (bytes.length > 17 && bytes[0] === PREVIEW_ENVELOPE_MAGIC) {
    const payloadLen = bytes.length - 17;
    const out = new Uint8Array(payloadLen);
    for (let i = 0; i < payloadLen; i++) {
      out[i] = bytes[17 + i] ^ bytes[1 + (i & 15)];
    }
    bytes.fill(0);
    return out.buffer;
  }
  return buf;
}

export async function fetchProtectedServerPreview(
  rawUrl: string,
  signal?: AbortSignal
): Promise<ArrayBuffer | null> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  // 1. Exchange preview reference for a single-use 60s IP/UA-bound HMAC ticket (no .mp3/.wav URL)
  const ticketRes = await fetch('/api/audio/ticket', {
    method: 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Trapex-Client': 'web-player-1',
    },
    body: JSON.stringify({ fileRef: trimmed }),
  }).catch(() => null);

  if (ticketRes && ticketRes.ok) {
    const ct = (ticketRes.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json')) {
      const data = (await ticketRes.json().catch(() => null)) as { ticket?: string } | null;
      if (data?.ticket) {
        // 2. Fetch XOR-masked opaque bytes via POST (blocks download managers & magic-byte sniffers)
        const streamRes = await fetch('/api/audio/stream', {
          method: 'POST',
          cache: 'no-store',
          credentials: 'same-origin',
          signal,
          headers: {
            'Content-Type': 'application/json',
            'X-Trapex-Client': 'web-player-1',
          },
          body: JSON.stringify({ ticket: data.ticket }),
        }).catch(() => null);

        if (streamRes && streamRes.ok) {
          const sct = (streamRes.headers.get('content-type') || '').toLowerCase();
          if (!sct.includes('text/html') && !sct.includes('application/json')) {
            const rawBuf = await streamRes.arrayBuffer();
            if (rawBuf.byteLength > 0) {
              return unmaskPreviewEnvelope(rawBuf);
            }
          }
        }
      }
    }
  }

  return null;
}

