import { Beat, CurrencyCode, Genre, LicensePackage, StudioInfo } from '../types';

export const GENRES: Genre[] = [
  'Trap',
  'Drill',
  'Hip-Hop',
  'Afrobeat',
  'R&B',
  'Boom Bap',
  'Melodic Trap',
];

export const ADMIN_PRIMARY_EMAIL = 'iamskytheonlyone@gmail.com';
export const UGX_RATE = 3700; // 1 USD = 3,700 UGX reference rate

export const DEFAULT_STUDIO_INFO: StudioInfo = {
  id: 'studioProfile',
  studioName: 'TRAPEX BOOMIN Studios',
  streetAddress: 'Mankindye',
  cityCountry: 'Kampala, Uganda',
  landmarkNote:
    'Located in Mankindye, Kampala · Open for in-person beat listening, vocal recording bookings, studio cash desk & worldwide online delivery.',
  studioHours: '',
  bookingEmail: 'booking@trapexboomin.com',
  whatsappNumber: '+256 700 000 000',
  instagramUrl: 'https://instagram.com/trapexboomin',
  youtubeUrl: 'https://youtube.com/@trapexboomin',
  tiktokUrl: 'https://tiktok.com/@trapexboomin',
  xUrl: 'https://x.com/trapexboomin',
  soundcloudUrl: 'https://soundcloud.com/trapexboomin',
  spotifyUrl: 'https://open.spotify.com',
  facebookUrl: 'https://facebook.com/trapexboomin',
};

export function usdToUgx(amountUsd: number): number {
  return Math.round((Number(amountUsd) || 0) * UGX_RATE);
}

export function ugxToUsd(amountUgx: number): number {
  return Number(((Number(amountUgx) || 0) / UGX_RATE).toFixed(6));
}

export function formatMoney(amountUsd: number, currency: CurrencyCode): string {
  if (currency === 'UGX') {
    const ugx = usdToUgx(amountUsd);
    return `UGX ${ugx.toLocaleString('en-US')}`;
  }
  return `$${amountUsd.toFixed(2)}`;
}

export function formatDuration(seconds: number): string {
  const clean = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(clean / 60);
  const secs = clean % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const MUSICAL_KEYS = [
  'C Minor', 'C# Minor', 'D Minor', 'D# Minor', 'E Minor', 'F Minor',
  'F# Minor', 'G Minor', 'G# Minor', 'A Minor', 'Bb Minor', 'B Minor',
  'C Major', 'D Major', 'E Major', 'F Major', 'G Major', 'A Major', 'B Major',
];

export const MOOD_PRESETS = [
  'Dark & Aggressive',
  'Hard & Energetic',
  'Melodic & Emotional',
  'Club & Bouncy',
  'Late Night & Lush',
  'Warm & Groovy',
  'Street & Gritty',
];

export function buildPreviewUrl(
  beat: Pick<Beat, 'id' | 'genre' | 'bpm' | 'musicalKey' | 'mp3FileName'> & {
    previewUrl?: string;
    wavFileName?: string;
  }
): string {
  const custom = (beat.previewUrl || '').trim();
  if (
    /^https?:\/\//i.test(custom) ||
    custom.startsWith('firestore://media/') ||
    custom.startsWith('/api/media/preview/')
  ) {
    return custom.slice(0, 500);
  }
  const params = new URLSearchParams({
    genre: beat.genre,
    bpm: String(beat.bpm),
    key: beat.musicalKey,
  });
  if (beat.mp3FileName) {
    params.set('file', beat.mp3FileName);
  } else if (beat.wavFileName) {
    params.set('wavFile', beat.wavFileName);
  }
  return `/api/audio/preview/${encodeURIComponent(beat.id)}?${params.toString()}`;
}

export const INITIAL_LICENSES: LicensePackage[] = [
  {
    id: 'mp3-lease',
    name: 'MP3 Lease',
    tierKey: 'mp3',
    tagline: 'Basic non-exclusive license for demos, mixtapes, and independent singles.',
    price: ugxToUsd(100000),
    formats: ['MP3'],
    features: [
      'Untagged 320kbps MP3 file',
      'Up to 100,000 audio streams',
      '1 commercial music video',
      'Non-exclusive rights · 10-year term',
      'Credit: Prod. by TRAPEX BOOMIN',
    ],
    agreementText:
      'NON-EXCLUSIVE MP3 LEASE AGREEMENT (TRAPEX BOOMIN): Licensee is granted non-exclusive rights to record vocals and distribute one (1) master recording incorporating the instrumental. Distribution is capped at 100,000 cumulative streams and 2,500 physical/digital sales. Licensor (TRAPEX BOOMIN) retains 100% copyright ownership and 50% publishing writer share. Mandatory credit: "Prod. by TRAPEX BOOMIN".',
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'wav-lease',
    name: 'WAV Lease',
    tierKey: 'wav',
    tagline: 'High-quality uncompressed 24-bit studio audio license for streaming releases.',
    price: ugxToUsd(180000),
    formats: ['MP3', 'WAV'],
    features: [
      'Untagged 24-bit WAV + 320kbps MP3',
      'Up to 500,000 audio streams',
      'Radio broadcast & live performance rights',
      'Monetized YouTube & Spotify distribution',
      'Credit: Prod. by TRAPEX BOOMIN',
    ],
    agreementText:
      'NON-EXCLUSIVE WAV LEASE AGREEMENT (TRAPEX BOOMIN): Licensee receives studio-grade 24-bit PCM WAV and 320kbps MP3 files for commercial release across Spotify, Apple Music, Tidal, and YouTube. Distribution cap: 500,000 streams and 10,000 unit sales. Includes non-profit and paid live performance rights. Licensor retains underlying composition ownership and 50% publishing share.',
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 'trackout-lease',
    name: 'Trackout Lease',
    tierKey: 'trackout',
    tagline: 'Individual audio stems for pro mixing engineers and studio vocal sculpting.',
    price: ugxToUsd(350000),
    formats: ['MP3', 'WAV', 'STEMS'],
    features: [
      'Individual separated WAV Stems (.zip)',
      '24-bit Master WAV + 320kbps MP3',
      'Up to 1,500,000 audio streams',
      'Full mix & master engineer flexibility',
      'Sync-ready for independent film & web',
    ],
    agreementText:
      'NON-EXCLUSIVE TRACKOUT STEMS AGREEMENT (TRAPEX BOOMIN): Grants full multitrack stem access (Drums, 808/Bass, Synths/Melodies, FX) alongside stereo 24-bit WAV and MP3 masters. Distribution cap: 1,500,000 streams and 25,000 commercial copies. Licensee may rearrange or mix stems around vocal performances without altering core composition publishing splits (50/50).',
    sortOrder: 3,
    isActive: true,
  },
  {
    id: 'unlimited-license',
    name: 'Unlimited License',
    tierKey: 'unlimited',
    tagline: 'Unlimited streams, sales, and commercial monetization under defined terms.',
    price: ugxToUsd(700000),
    formats: ['MP3', 'WAV', 'STEMS'],
    features: [
      'MP3 + 24-bit WAV + Full Trackout Stems',
      'Unlimited audio & video streams',
      'Unlimited radio & live show performances',
      'No unit sales ceiling for 1 master track',
      'Priority studio support from TRAPEX BOOMIN',
    ],
    agreementText:
      'UNLIMITED NON-EXCLUSIVE LICENSE AGREEMENT (TRAPEX BOOMIN): Grants unlimited streaming, digital downloads, radio play, and live performance rights for one (1) commercial song without stream caps. Includes full Trackout Stems, 24-bit WAV, and MP3. Rights remain non-exclusive until another party acquires Exclusive Rights; existing Unlimited licenses remain permanently valid.',
    sortOrder: 4,
    isActive: true,
  },
  {
    id: 'exclusive-rights',
    name: 'Exclusive Rights',
    tierKey: 'exclusive',
    tagline: 'Full exclusive beat acquisition — immediately removed from the store.',
    price: ugxToUsd(2500000),
    formats: ['MP3', 'WAV', 'STEMS'],
    features: [
      'Beat permanently removed from store',
      'Full Master WAV + Trackout Stems + MP3',
      'Unlimited commercial & major label release',
      'Custom contract & split-sheet registration',
      'Exclusive ownership transfer certificate',
    ],
    agreementText:
      'EXCLUSIVE RIGHTS ACQUISITION AGREEMENT (TRAPEX BOOMIN): Upon verified full payment, TRAPEX BOOMIN immediately retires the instrumental from future commercial licensing and grants Licensee exclusive master recording rights worldwide in perpetuity. Includes all separated Trackout Stems, 24-bit WAV, and MP3 masters. Publishing splits remain standard 50% Producer / 50% Artist unless separately negotiated.',
    sortOrder: 5,
    isActive: true,
  },
];

export const INITIAL_BEATS: Beat[] = [
  {
    id: 'beat-midnight-kampala',
    title: 'Midnight Kampala',
    producer: 'TRAPEX BOOMIN',
    genre: 'Drill',
    bpm: 142,
    musicalKey: 'C# Minor',
    durationSec: 174,
    basePrice: ugxToUsd(100000),
    artworkUrl: '/src/assets/images/beat_cover_midnight_drill_1796939194991.jpg',
    previewUrl: '/api/audio/preview/beat-midnight-kampala?genre=Drill&bpm=142&key=C%23+Minor',
    hasWav: true,
    hasStems: true,
    mp3FileName: '',
    wavFileName: '',
    stemFileName: '',
    tags: ['Dark', 'Sliding 808', 'UK/EA Drill'],
    featured: true,
    trending: true,
    isNewRelease: true,
    isExclusiveSold: false,
    exclusiveOrderId: '',
    isPublished: true,
    plays: 18420,
  },
  {
    id: 'beat-obsidian-crown',
    title: 'Obsidian Crown',
    producer: 'TRAPEX BOOMIN',
    genre: 'Trap',
    bpm: 148,
    musicalKey: 'F Minor',
    durationSec: 168,
    basePrice: ugxToUsd(100000),
    artworkUrl: '/src/assets/images/beat_cover_obsidian_trap_1796939193179.jpg',
    previewUrl: '/api/audio/preview/beat-obsidian-crown?genre=Trap&bpm=148&key=F+Minor',
    hasWav: true,
    hasStems: true,
    mp3FileName: '',
    wavFileName: '',
    stemFileName: '',
    tags: ['Hard 808', 'Arena Trap', 'Anthem'],
    featured: true,
    trending: true,
    isNewRelease: false,
    isExclusiveSold: false,
    exclusiveOrderId: '',
    isPublished: true,
    plays: 24910,
  },
  {
    id: 'beat-kampala-gold',
    title: 'Kampala Gold',
    producer: 'TRAPEX BOOMIN',
    genre: 'Afrobeat',
    bpm: 108,
    musicalKey: 'A Minor',
    durationSec: 186,
    basePrice: ugxToUsd(100000),
    artworkUrl: '/src/assets/images/beat_cover_kampala_gold_1796939193752.jpg',
    previewUrl: '/api/audio/preview/beat-kampala-gold?genre=Afrobeat&bpm=108&key=A+Minor',
    hasWav: true,
    hasStems: true,
    mp3FileName: '',
    wavFileName: '',
    stemFileName: '',
    tags: ['Log Drum', 'Warm Percussion', 'Groove'],
    featured: true,
    trending: false,
    isNewRelease: true,
    isExclusiveSold: false,
    exclusiveOrderId: '',
    isPublished: true,
    plays: 15280,
  },
  {
    id: 'beat-velvet-horizon',
    title: 'Velvet Horizon',
    producer: 'TRAPEX BOOMIN',
    genre: 'R&B',
    bpm: 94,
    musicalKey: 'D# Minor',
    durationSec: 198,
    basePrice: ugxToUsd(100000),
    artworkUrl: '/src/assets/images/beat_cover_velvet_rnb_1796939193933.jpg',
    previewUrl: '/api/audio/preview/beat-velvet-horizon?genre=R%26B&bpm=94&key=D%23+Minor',
    hasWav: true,
    hasStems: true,
    mp3FileName: '',
    wavFileName: '',
    stemFileName: '',
    tags: ['Late Night', 'Analog Synth', 'Lush'],
    featured: true,
    trending: true,
    isNewRelease: false,
    isExclusiveSold: false,
    exclusiveOrderId: '',
    isPublished: true,
    plays: 19640,
  },
  {
    id: 'beat-neon-echoes',
    title: 'Neon Echoes',
    producer: 'TRAPEX BOOMIN',
    genre: 'Melodic Trap',
    bpm: 136,
    musicalKey: 'G Minor',
    durationSec: 162,
    basePrice: ugxToUsd(100000),
    artworkUrl: '',
    previewUrl: '/api/audio/preview/beat-neon-echoes?genre=Melodic+Trap&bpm=136&key=G+Minor',
    hasWav: true,
    hasStems: true,
    mp3FileName: '',
    wavFileName: '',
    stemFileName: '',
    tags: ['Arpeggio', 'Emotional', 'Wave'],
    featured: false,
    trending: true,
    isNewRelease: true,
    isExclusiveSold: false,
    exclusiveOrderId: '',
    isPublished: true,
    plays: 12150,
  },
  {
    id: 'beat-concrete-cipher',
    title: 'Concrete Cipher',
    producer: 'TRAPEX BOOMIN',
    genre: 'Boom Bap',
    bpm: 90,
    musicalKey: 'E Minor',
    durationSec: 192,
    basePrice: ugxToUsd(100000),
    artworkUrl: '',
    previewUrl: '/api/audio/preview/beat-concrete-cipher?genre=Boom+Bap&bpm=90&key=E+Minor',
    hasWav: true,
    hasStems: true,
    mp3FileName: '',
    wavFileName: '',
    stemFileName: '',
    tags: ['Analog Chop', 'Vinyl Drums', 'Lyricist'],
    featured: false,
    trending: false,
    isNewRelease: true,
    isExclusiveSold: false,
    exclusiveOrderId: '',
    isPublished: true,
    plays: 8930,
  },
  {
    id: 'beat-skyline-anthem',
    title: 'Skyline Anthem',
    producer: 'TRAPEX BOOMIN',
    genre: 'Hip-Hop',
    bpm: 98,
    musicalKey: 'Bb Minor',
    durationSec: 178,
    basePrice: ugxToUsd(100000),
    artworkUrl: '',
    previewUrl: '/api/audio/preview/beat-skyline-anthem?genre=Hip-Hop&bpm=98&key=Bb+Minor',
    hasWav: true,
    hasStems: true,
    mp3FileName: '',
    wavFileName: '',
    stemFileName: '',
    tags: ['Brass', 'Stadium', 'Clean'],
    featured: false,
    trending: true,
    isNewRelease: false,
    isExclusiveSold: false,
    exclusiveOrderId: '',
    isPublished: true,
    plays: 14710,
  },
  {
    id: 'beat-phantom-808',
    title: 'Phantom 808',
    producer: 'TRAPEX BOOMIN',
    genre: 'Trap',
    bpm: 154,
    musicalKey: 'D Minor',
    durationSec: 156,
    basePrice: ugxToUsd(100000),
    artworkUrl: '',
    previewUrl: '/api/audio/preview/beat-phantom-808?genre=Trap&bpm=154&key=D+Minor',
    hasWav: true,
    hasStems: true,
    mp3FileName: '',
    wavFileName: '',
    stemFileName: '',
    tags: ['Heavy Sub', 'Club', 'High Energy'],
    featured: false,
    trending: false,
    isNewRelease: true,
    isExclusiveSold: false,
    exclusiveOrderId: '',
    isPublished: true,
    plays: 11320,
  },
];
