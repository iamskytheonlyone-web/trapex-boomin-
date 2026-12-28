export type Genre =
  | 'Trap'
  | 'Drill'
  | 'Hip-Hop'
  | 'Afrobeat'
  | 'R&B'
  | 'Boom Bap'
  | 'Melodic Trap'
  | 'Dancehall'
  | 'Afropop'
  | 'Amapiano'
  | 'Afro-Fusion'
  | 'Afroswing'
  | 'Reggae'
  | 'Reggaeton'
  | 'Soca'
  | 'Zouk'
  | 'Latin'
  | 'UK Drill'
  | 'Rage'
  | 'Pluggnb'
  | 'Phonk'
  | 'Lo-Fi'
  | 'Kidandali'
  | 'Bongo Flava'
  | 'Gengetone'
  | 'Gqom'
  | 'Kwaito'
  | 'Pop'
  | 'Soul'
  | 'Gospel'
  | 'Funk'
  | 'Disco'
  | 'House'
  | 'Electronic'
  | 'EDM'
  | 'Dubstep'
  | 'UK Garage'
  | 'Rock'
  | 'Jazz'
  | 'Acoustic'
  | 'Ambient'
  | 'Cinematic'
  | 'Country'
  | 'Other';

export type LicenseTierKey = 'mp3' | 'wav' | 'trackout' | 'unlimited' | 'exclusive';

export type CurrencyCode = 'USD' | 'UGX';

export interface Beat {
  id: string;
  title: string;
  producer: string;
  genre: Genre;
  bpm: number;
  musicalKey: string;
  durationSec: number;
  basePrice: number;
  artworkUrl: string;
  previewUrl: string;
  mood?: string;
  description?: string;
  hasWav: boolean;
  hasStems: boolean;
  mp3FileName: string;
  wavFileName: string;
  stemFileName: string;
  tags: string[];
  featured: boolean;
  trending: boolean;
  isNewRelease: boolean;
  isExclusiveSold: boolean;
  exclusiveOrderId: string;
  isPublished: boolean;
  isComingSoon?: boolean;
  plays: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LicensePackage {
  id: string;
  name: string;
  tierKey: LicenseTierKey;
  tagline: string;
  price: number;
  formats: string[];
  features: string[];
  agreementText: string;
  sortOrder: number;
  isActive: boolean;
  updatedAt?: unknown;
}

export interface DiscountCode {
  id: string;
  code: string;
  percentOff: number;
  description: string;
  isActive: boolean;
  createdAt?: unknown;
}

export interface CartItem {
  beat: Beat;
  license: LicensePackage;
  price: number;
}

export interface OrderItem {
  beatId: string;
  beatTitle: string;
  licenseId: string;
  licenseName: string;
  tierKey: LicenseTierKey;
  formats: string[];
  price: number;
  artworkUrl?: string;
  bpm?: number;
  musicalKey?: string;
  genre?: string;
  mp3FileName?: string;
  wavFileName?: string;
  stemFileName?: string;
}

export type ManualPaymentMethod = 'mobile_money' | 'bank_transfer' | 'cash_studio';

export type OrderStatus =
  | 'requested'
  | 'pending'
  | 'awaiting_payment'
  | 'payment_sent'
  | 'paid'
  | 'failed';

export interface Order {
  id: string;
  userId: string;
  customerEmail: string;
  customerName: string;
  payerPhone: string;
  paymentNote: string;
  items: OrderItem[];
  subtotal: number;
  discountCode: string;
  discountAmount: number;
  total: number;
  currency: CurrencyCode;
  paymentProvider: ManualPaymentMethod;
  status: OrderStatus;
  paymentNumber?: string;
  paymentInstructions?: string;
  paymentReference: string;
  verificationToken: string;
  approvedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CashierApproval {
  email: string;
  displayName: string;
  isActive: boolean;
  approvedBy: string;
  createdAt?: unknown;
}

export type ProducerRoleType = 'main' | 'backup';

export interface ProducerApproval {
  email: string;
  displayName: string;
  roleType: ProducerRoleType;
  isActive: boolean;
  approvedBy: string;
  createdAt?: unknown;
}

export interface CustomerProfile {
  uid: string;
  email: string;
  displayName: string;
  artistName: string;
  country: string;
  phone: string;
  avatarUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavedDpAccount {
  email: string;
  displayName: string;
  avatarUrl: string;
  roleLabel?: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'new' | 'replied';
  createdAt?: unknown;
}

export interface SafePasswordAccount {
  id: string;
  email: string;
  displayName: string;
  artistName: string;
  country: string;
  phone: string;
  avatarUrl?: string;
  hasPassword: boolean;
  passwordStatus: string;
  emailVerified: boolean;
  verifiedAt: string | null;
  resetRequired: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

export interface OrderChatMessage {
  id: string;
  orderId: string;
  senderId: string;
  senderEmail: string;
  senderName: string;
  senderRole: 'buyer' | 'cashier' | 'admin';
  text: string;
  createdAt?: unknown;
}

export interface StudioInfo {
  id: string;
  studioName: string;
  streetAddress: string;
  cityCountry: string;
  landmarkNote: string;
  studioHours: string;
  bookingEmail: string;
  whatsappNumber: string;
  instagramUrl: string;
  youtubeUrl: string;
  tiktokUrl: string;
  xUrl: string;
  soundcloudUrl: string;
  spotifyUrl: string;
  facebookUrl: string;
  updatedAt?: unknown;
}

export interface YouTubeVideoItem {
  videoId: string;
  title: string;
  authorName: string;
  thumbnailUrl: string;
  watchUrl: string;
  embedUrl: string;
  publishedAt?: string;
  views?: string;
  beatId?: string;
  isPinned?: boolean;
}

export interface YouTubeChannelSummary {
  channelId: string;
  title: string;
  handle: string;
  channelUrl: string;
  avatarUrl?: string;
  subscriberCount?: string;
  videoCount?: string;
}

export interface YouTubeFeedResponse {
  ok: boolean;
  mode: 'youtube_data_api_v3' | 'youtube_public_feed' | 'pinned_only';
  apiKeyConfigured: boolean;
  channel: YouTubeChannelSummary;
  pinnedVideos: YouTubeVideoItem[];
  videos: YouTubeVideoItem[];
  error?: string;
}

export type AppPage = 'login' | 'home' | 'store' | 'licensing' | 'about' | 'contact' | 'account' | 'cashier' | 'admin';
