import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import { execFile, execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import nodemailer from 'nodemailer';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import { createZipArchive, synthesizeBeatWav, type BeatAudioSpec } from './server/audioSynth.ts';

const ROOT_DIR = process.cwd();
const STORAGE_DIR = path.resolve(ROOT_DIR, 'storage');
const PREVIEW_DIR = path.join(STORAGE_DIR, 'previews');
const PREVIEW_CACHE_DIR = path.join(STORAGE_DIR, 'preview-cache');
const MASTERS_DIR = path.join(STORAGE_DIR, 'masters');
const STEMS_DIR = path.join(STORAGE_DIR, 'stems');
const ARTWORK_DIR = path.join(STORAGE_DIR, 'artworks');
const DATA_DIR = path.resolve(ROOT_DIR, '.data');

for (const dir of [STORAGE_DIR, PREVIEW_DIR, PREVIEW_CACHE_DIR, MASTERS_DIR, STEMS_DIR, ARTWORK_DIR, DATA_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const FFMPEG_AVAILABLE = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore', timeout: 3000 });
    return true;
  } catch {
    return false;
  }
})();

const BLOCKED_DOWNLOADER_UA_RE =
  /\b(fdm|free download manager|idm|internet download manager|internet download|tonec|adm|1dm|eagleget|flashget|orbit|getright|gozilla|mass downloader|reget|netants|star downloader|leechget|free downloader|download ninja|chrono|xdm|xtreme download manager|neatdm|neat download manager|motrix|persepolis|uget|kget|dap|download accelerator|aria2|wget|curl|pycurl|python-requests|python-urllib|go-http-client|node-fetch|axios\/|okhttp|java\/|php\/|ruby|libwww-perl|httrack|jdownloader|axel|yt-dlp|youtube-dl|gallery-dl|downloadhelper|cococut|stream recorder|savefrom|sniffer|leech|scraper|spider|bot\b)\b/i;

const PREVIEW_CLIENT_HEADER = 'x-trapex-client';
const PREVIEW_CLIENT_VALUE = 'web-player-1';
const PREVIEW_ENVELOPE_MAGIC = 0x54;
const usedPreviewNonces = new Map<string, number>();
const previewRateWindows = new Map<string, { count: number; resetAt: number }>();

function pruneUsedPreviewNonces(now: number): void {
  if (usedPreviewNonces.size < 500) return;
  for (const [nonce, exp] of usedPreviewNonces.entries()) {
    if (exp <= now) usedPreviewNonces.delete(nonce);
  }
}

function getPreviewClientFingerprint(req: Request): string {
  const ua = String(req.headers['user-agent'] || '');
  const ip = String(req.ip || req.socket.remoteAddress || '');
  return crypto.createHash('sha256').update(`${ip}|${ua}`).digest('base64url').slice(0, 16);
}

function checkPreviewRateLimit(req: Request, maxPerMinute = 30): boolean {
  const now = Date.now();
  const key = String(req.ip || req.socket.remoteAddress || 'unknown');
  if (previewRateWindows.size > 2000) {
    for (const [k, v] of previewRateWindows.entries()) {
      if (v.resetAt <= now) previewRateWindows.delete(k);
    }
  }
  const existing = previewRateWindows.get(key);
  if (!existing || existing.resetAt <= now) {
    previewRateWindows.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (existing.count >= maxPerMinute) return false;
  existing.count += 1;
  return true;
}

function isSameOriginPreviewRequest(req: Request): boolean {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
  if (!host) return true;
  const origin = String(req.headers.origin || '').trim();
  const referer = String(req.headers.referer || '').trim();
  if (origin) {
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }
  return true;
}

function isBlockedDownloadManagerRequest(req: Request): boolean {
  const ua = String(req.headers['user-agent'] || '').trim();
  if (!ua || BLOCKED_DOWNLOADER_UA_RE.test(ua)) return true;

  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'cross-site') return true;

  const fetchMode = String(req.headers['sec-fetch-mode'] || '').toLowerCase();
  if (fetchMode === 'navigate') return true;

  const fetchDest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
  if (['document', 'audio', 'video', 'object', 'embed'].includes(fetchDest)) return true;

  if (req.headers.range) return true;
  if (!isSameOriginPreviewRequest(req)) return true;
  if (String(req.headers[PREVIEW_CLIENT_HEADER] || '') !== PREVIEW_CLIENT_VALUE) return true;

  return false;
}

function extractPreviewFileRef(rawRef: string): string {
  const trimmed = String(rawRef || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/media/preview/')) {
    return decodeURIComponent(trimmed.slice('/api/media/preview/'.length).split('?')[0] || '');
  }
  if (trimmed.startsWith('/api/audio/preview/')) {
    try {
      const parsed = new URL(trimmed, 'http://localhost');
      return parsed.searchParams.get('file') || '';
    } catch {
      return '';
    }
  }
  return path.basename(trimmed);
}

function signPreviewTicket(fileName: string, req: Request): string {
  const nonce = crypto.randomBytes(12).toString('base64url');
  const exp = Date.now() + 60_000;
  const fp = getPreviewClientFingerprint(req);
  const payload = Buffer.from(JSON.stringify({ f: fileName, n: nonce, e: exp, h: fp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(`ptk:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAndConsumePreviewTicket(ticket: string, req: Request): string | null {
  if (!ticket || typeof ticket !== 'string' || !ticket.includes('.')) return null;
  const parts = ticket.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', SIGNING_SECRET).update(`ptk:${payload}`).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      f?: string;
      n?: string;
      e?: number;
      h?: string;
    };
    const now = Date.now();
    if (!parsed.f || !parsed.n || !parsed.e || !parsed.h || now > parsed.e) return null;
    // Reject ticket if handed off from the browser to an external desktop download manager (different UA/IP)
    if (parsed.h !== getPreviewClientFingerprint(req)) return null;
    pruneUsedPreviewNonces(now);
    if (usedPreviewNonces.has(parsed.n)) return null;
    usedPreviewNonces.set(parsed.n, parsed.e);
    return parsed.f;
  } catch {
    return null;
  }
}

function maskPreviewBytes(raw: Buffer): Buffer {
  // Wrap in a random-key XOR envelope so IDM/FDM magic-byte sniffers never detect MP3/WAV headers
  const key = crypto.randomBytes(16);
  const out = Buffer.allocUnsafe(1 + key.length + raw.length);
  out[0] = PREVIEW_ENVELOPE_MAGIC;
  key.copy(out, 1);
  for (let i = 0; i < raw.length; i++) {
    out[17 + i] = raw[i] ^ key[i & 15];
  }
  return out;
}

function createTrimmedPreviewWithFfmpeg(inputPath: string, outputPath: string, maxSeconds = 30): Promise<boolean> {
  if (!FFMPEG_AVAILABLE) return Promise.resolve(false);
  const fadeOutStart = Math.max(0, maxSeconds - 2.5).toFixed(2);
  const args = [
    '-y',
    '-i',
    inputPath,
    '-t',
    String(maxSeconds),
    '-vn',
    '-af',
    `afade=t=in:st=0:d=0.08,afade=t=out:st=${fadeOutStart}:d=2.5`,
    '-ar',
    '44100',
    '-ac',
    '2',
    '-b:a',
    '96k',
    '-f',
    'mp3',
    outputPath,
  ];
  return new Promise((resolve) => {
    execFile('ffmpeg', args, { timeout: 25000 }, (err) => {
      if (err || !fs.existsSync(outputPath)) {
        resolve(false);
        return;
      }
      resolve(true);
    });
  });
}

async function resolveClippedPreviewPath(filePath: string): Promise<string> {
  if (!FFMPEG_AVAILABLE) return filePath;
  const baseName = path.basename(filePath).replace(/[^a-zA-Z0-9._\-]/g, '');
  const stat = fs.statSync(filePath);
  const cacheName = `clip30_${stat.size}_${baseName}.mp3`;
  const cachedClipPath = resolveSafePath(PREVIEW_CACHE_DIR, cacheName);
  if (!cachedClipPath) return filePath;
  if (!fs.existsSync(cachedClipPath)) {
    const ok = await createTrimmedPreviewWithFfmpeg(filePath, cachedClipPath, 30);
    if (!ok) return filePath;
  }
  return cachedClipPath;
}

async function sendProtectedPreviewFile(req: Request, res: Response, filePath: string, masked = false): Promise<void> {
  if (isBlockedDownloadManagerRequest(req)) {
    res.status(403).json({ error: 'Direct download managers are not permitted.' });
    return;
  }

  const servePath = await resolveClippedPreviewPath(filePath);
  const headers: Record<string, string> = {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': 'inline',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    'Pragma': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow',
  };

  if (masked) {
    const maskedBuf = maskPreviewBytes(fs.readFileSync(servePath));
    headers['Content-Length'] = String(maskedBuf.length);
    res.status(200).set(headers).send(maskedBuf);
    return;
  }

  const stat = fs.statSync(servePath);
  headers['Content-Length'] = String(stat.size);
  res.status(200).set(headers);
  fs.createReadStream(servePath).pipe(res);
}

const firebaseConfigPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'))
  : { projectId: '' };

const adminApp = firebaseConfig.projectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId })
  : null;

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'iamskytheonlyone@gmail.com').toLowerCase().trim();
const SIGNING_SECRET = process.env.PAYMENT_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');

const DEFAULT_AUDIO_CATALOG: Record<string, BeatAudioSpec> = {};

const audioCache = new Map<string, Buffer>();

function getCachedAudio(spec: BeatAudioSpec): Buffer {
  const cacheKey = `${spec.id}-${spec.genre}-${spec.bpm}-${spec.musicalKey}`;
  const cached = audioCache.get(cacheKey);
  if (cached) return cached;
  const generated = synthesizeBeatWav(spec, 'full', spec.durationSec || 30);
  audioCache.set(cacheKey, generated);
  return generated;
}

interface VerifiedOrderReceipt {
  orderId: string;
  userId: string;
  provider: string;
  paymentReference: string;
  amount: number;
  currency: string;
  items: { beatId: string; tierKey: string; beatTitle?: string }[];
  approvedBy?: string;
  verifiedAt: string;
}

interface ApprovedCashierRecord {
  email: string;
  displayName: string;
  isActive: boolean;
}

interface ApprovedProducerRecord {
  email: string;
  displayName: string;
  roleType: 'main' | 'backup';
  isActive: boolean;
}

const VERIFIED_ORDERS_FILE = path.join(DATA_DIR, 'verified-orders.json');
const APPROVED_CASHIERS_FILE = path.join(DATA_DIR, 'approved-cashiers.json');
const APPROVED_PRODUCERS_FILE = path.join(DATA_DIR, 'approved-producers.json');
const PASSWORD_ACCOUNTS_FILE = path.join(DATA_DIR, 'password-accounts.json');
const VERIFICATION_CODES_FILE = path.join(DATA_DIR, 'email-verifications.json');
const YOUTUBE_VIDEOS_FILE = path.join(DATA_DIR, 'youtube-videos.json');

interface PasswordAccountRecord {
  id: string;
  email: string;
  displayName: string;
  artistName: string;
  country: string;
  phone: string;
  avatarUrl?: string;
  passwordHash: string;
  emailVerified: boolean;
  verifiedAt?: string;
  resetRequired: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

interface EmailVerificationRecord {
  email: string;
  codeHash: string;
  purpose: 'signup' | 'reset' | 'admin_verify';
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

function loadPasswordAccounts(): PasswordAccountRecord[] {
  try {
    if (!fs.existsSync(PASSWORD_ACCOUNTS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(PASSWORD_ACCOUNTS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePasswordAccounts(list: PasswordAccountRecord[]): void {
  fs.writeFileSync(PASSWORD_ACCOUNTS_FILE, JSON.stringify(list, null, 2), 'utf8');
}

function loadVerificationRecords(): Record<string, EmailVerificationRecord> {
  try {
    if (!fs.existsSync(VERIFICATION_CODES_FILE)) return {};
    return JSON.parse(fs.readFileSync(VERIFICATION_CODES_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function saveVerificationRecords(map: Record<string, EmailVerificationRecord>): void {
  fs.writeFileSync(VERIFICATION_CODES_FILE, JSON.stringify(map, null, 2), 'utf8');
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

function hashVerificationCode(email: string, code: string): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`${email.toLowerCase().trim()}:${code}`)
    .digest('hex');
}

function verifyStoredCode(email: string, code: string, expectedHash: string): boolean {
  const actual = hashVerificationCode(email, code);
  const actualBuf = Buffer.from(actual, 'hex');
  const expBuf = Buffer.from(expectedHash, 'hex');
  if (actualBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expBuf);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

async function sendVerificationEmail(
  toEmail: string,
  code: string,
  purpose: 'signup' | 'reset' | 'admin_verify'
): Promise<void> {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  if (!smtpUser || !smtpPass) {
    throw new Error('SMTP_NOT_CONFIGURED');
  }
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user: smtpUser, pass: smtpPass },
  });

  const actionText =
    purpose === 'reset'
      ? 'reset your password on TRAPEX BOOMIN'
      : purpose === 'admin_verify'
        ? 'verify your email address on TRAPEX BOOMIN'
        : 'complete your account registration on TRAPEX BOOMIN';

  const safeCode = escapeHtml(code);
  const safeAction = escapeHtml(actionText);
  await transporter.sendMail({
    from: process.env.SMTP_FROM || `"TRAPEX BOOMIN" <${smtpUser}>`,
    to: toEmail,
    subject: `TRAPEX BOOMIN Verification Code: ${code}`,
    text: `Your TRAPEX BOOMIN verification code is: ${code}\n\nUse this 6-digit code to ${actionText}. It expires in 10 minutes.\n\nIf you did not request this code, you can ignore this email.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#09090D;color:#F4F4F6;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#8B5CF6;">TRAPEX BOOMIN</h2>
      <p style="margin:0 0 16px;font-size:14px;color:#D4D4D8;">Enter the 6-digit verification code below to ${safeAction}:</p>
      <div style="font-size:32px;font-weight:bold;letter-spacing:8px;padding:16px;text-align:center;background:#111118;border:1px solid #7C3AED;border-radius:10px;color:#FFFFFF;">${safeCode}</div>
      <p style="margin:16px 0 0;font-size:12px;color:#A1A1AA;">This code expires in 10 minutes. Never share it with anyone.</p>
    </div>`,
  });
}

function toSafeAccountSummary(acc: PasswordAccountRecord) {
  return {
    id: acc.id,
    email: acc.email,
    displayName: acc.displayName,
    artistName: acc.artistName,
    country: acc.country,
    phone: acc.phone,
    avatarUrl: acc.avatarUrl || '',
    hasPassword: Boolean(acc.passwordHash),
    passwordStatus: acc.resetRequired
      ? 'Reset Required'
      : acc.passwordHash
        ? 'Encrypted (scrypt)'
        : 'Not Set',
    emailVerified: acc.emailVerified,
    verifiedAt: acc.verifiedAt || null,
    resetRequired: acc.resetRequired,
    createdAt: acc.createdAt,
    updatedAt: acc.updatedAt,
    lastLoginAt: acc.lastLoginAt || null,
  };
}

function signAccountSessionToken(acc: PasswordAccountRecord): string {
  const payloadObj = {
    id: acc.id,
    email: acc.email,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAccountSessionToken(token: string): { id: string; email: string } | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      id: string;
      email: string;
      exp: number;
    };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return { id: parsed.id, email: parsed.email };
  } catch {
    return null;
  }
}

function loadVerifiedReceipts(): Record<string, VerifiedOrderReceipt> {
  try {
    if (!fs.existsSync(VERIFIED_ORDERS_FILE)) return {};
    return JSON.parse(fs.readFileSync(VERIFIED_ORDERS_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function saveVerifiedReceipt(receipt: VerifiedOrderReceipt): void {
  const existing = loadVerifiedReceipts();
  existing[receipt.orderId] = receipt;
  fs.writeFileSync(VERIFIED_ORDERS_FILE, JSON.stringify(existing, null, 2), 'utf8');
}

function loadApprovedCashiers(): ApprovedCashierRecord[] {
  try {
    if (!fs.existsSync(APPROVED_CASHIERS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(APPROVED_CASHIERS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveApprovedCashiers(list: ApprovedCashierRecord[]): void {
  fs.writeFileSync(APPROVED_CASHIERS_FILE, JSON.stringify(list, null, 2), 'utf8');
}

function loadApprovedProducers(): ApprovedProducerRecord[] {
  try {
    if (!fs.existsSync(APPROVED_PRODUCERS_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(APPROVED_PRODUCERS_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveApprovedProducers(list: ApprovedProducerRecord[]): void {
  fs.writeFileSync(APPROVED_PRODUCERS_FILE, JSON.stringify(list, null, 2), 'utf8');
}

function isProducerOrAdminEmail(email?: string): boolean {
  const normalized = (email || '').toLowerCase().trim();
  if (!normalized) return false;
  if (normalized === ADMIN_EMAIL) return true;
  return loadApprovedProducers().some(
    (p) => p.email.toLowerCase().trim() === normalized && p.isActive === true
  );
}

function isCashierOrAdminEmail(email?: string): boolean {
  const normalized = (email || '').toLowerCase().trim();
  if (!normalized) return false;
  if (normalized === ADMIN_EMAIL) return true;
  return loadApprovedCashiers().some(
    (c) => c.email.toLowerCase().trim() === normalized && c.isActive === true
  );
}

function signVerificationToken(receipt: VerifiedOrderReceipt): string {
  const payload = Buffer.from(JSON.stringify(receipt), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyVerificationToken(token: string): VerifiedOrderReceipt | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as VerifiedOrderReceipt;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    if (!adminApp) {
      res.status(503).json({ error: 'Firebase project configuration unavailable.' });
      return;
    }
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email required.' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    const email = (req.user?.email || '').toLowerCase().trim();
    if (!email || email !== ADMIN_EMAIL || !req.user?.email_verified) {
      res.status(403).json({ error: 'Developer administrator permission required.' });
      return;
    }
    next();
  });
}

function requireProducerOrAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    const email = (req.user?.email || '').toLowerCase().trim();
    if (!req.user?.email_verified || !isProducerOrAdminEmail(email)) {
      res.status(403).json({ error: 'Approved producer or developer admin permission required.' });
      return;
    }
    next();
  });
}

function requireCashierOrAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    const email = (req.user?.email || '').toLowerCase().trim();
    if (!req.user?.email_verified || !isCashierOrAdminEmail(email)) {
      res.status(403).json({ error: 'Approved cashier or administrator permission required.' });
      return;
    }
    next();
  });
}

function resolveSafePath(baseDir: string, fileName: string): string | null {
  if (!fileName || typeof fileName !== 'string') return null;
  const sanitized = path.basename(fileName);
  if (!/^[a-zA-Z0-9._\-]+$/.test(sanitized)) return null;
  const resolved = path.resolve(baseDir, sanitized);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function sendRangeBuffer(req: Request, res: Response, buf: Buffer, mimeType: string) {
  const total = buf.length;
  const range = req.headers.range;
  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (match) {
      const start = Math.min(parseInt(match[1], 10), total - 1);
      const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
      const chunk = buf.subarray(start, end + 1);
      res.status(206).set({
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunk.length),
        'Content-Type': mimeType,
        'Cache-Control': 'public, max-age=3600',
      });
      res.send(chunk);
      return;
    }
  }
  res.status(200).set({
    'Accept-Ranges': 'bytes',
    'Content-Length': String(total),
    'Content-Type': mimeType,
    'Cache-Control': 'public, max-age=3600',
  });
  res.send(buf);
}

function sendRangeFile(req: Request, res: Response, filePath: string, mimeType: string) {
  const stat = fs.statSync(filePath);
  const total = stat.size;
  const range = req.headers.range;
  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (match) {
      const start = Math.min(parseInt(match[1], 10), Math.max(0, total - 1));
      const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
      res.status(206).set({
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(end - start + 1),
        'Content-Type': mimeType,
        'Cache-Control': 'public, max-age=3600',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
  }
  res.status(200).set({
    'Accept-Ranges': 'bytes',
    'Content-Length': String(total),
    'Content-Type': mimeType,
    'Cache-Control': 'public, max-age=3600',
  });
  fs.createReadStream(filePath).pipe(res);
}

function getAudioMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.wav') return 'audio/wav';
  return 'audio/mpeg';
}

function resolveUploadExtension(originalName: string, mimeType: string): string {
  const rawExt = path.extname(originalName || '').toLowerCase();
  if (rawExt) return rawExt;
  const mime = (mimeType || '').toLowerCase();
  if (mime === 'audio/mpeg' || mime === 'audio/mp3' || mime === 'audio/x-mpeg') return '.mp3';
  if (mime === 'audio/wav' || mime === 'audio/x-wav' || mime === 'audio/wave' || mime === 'audio/vnd.wave') return '.wav';
  if (mime === 'image/jpeg') return '.jpg';
  if (mime === 'image/png') return '.png';
  if (mime === 'image/webp') return '.webp';
  if (mime === 'application/zip' || mime === 'application/x-zip-compressed') return '.zip';
  return '';
}

const uploadStorage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 120 * 1024 * 1024 },
});

const TIER_FORMATS: Record<string, string[]> = {
  mp3: ['mp3'],
  wav: ['mp3', 'wav'],
  trackout: ['mp3', 'wav', 'stems'],
  unlimited: ['mp3', 'wav', 'stems'],
  exclusive: ['mp3', 'wav', 'stems'],
};

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'TRAPEX BOOMIN API' });
  });

  // Public SMTP readiness status (never reveals credentials)
  app.get('/api/auth/email-config', (_req, res) => {
    res.json({ smtpConfigured: isSmtpConfigured() });
  });

  // Request a 6-digit Gmail verification code for signup or password reset
  app.post('/api/auth/request-code', async (req, res) => {
    const { email, purpose } = req.body || {};
    const normalizedEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 160) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const resolvedPurpose: 'signup' | 'reset' = purpose === 'reset' ? 'reset' : 'signup';

    if (resolvedPurpose === 'reset') {
      const existingAcc = loadPasswordAccounts().find((a) => a.email === normalizedEmail);
      if (!existingAcc) {
        res.status(404).json({ error: 'No password account found for that email address.' });
        return;
      }
    }

    if (!isSmtpConfigured()) {
      res.status(503).json({
        smtpConfigured: false,
        error: 'Gmail verification mailer is not configured yet. Set SMTP_USER and SMTP_PASS in app Secrets.',
      });
      return;
    }

    const records = loadVerificationRecords();
    const existingRec = records[normalizedEmail];
    const now = Date.now();
    if (existingRec && now - existingRec.lastSentAt < 30_000) {
      const waitSec = Math.ceil((30_000 - (now - existingRec.lastSentAt)) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting another code.` });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    try {
      await sendVerificationEmail(normalizedEmail, code, resolvedPurpose);
      records[normalizedEmail] = {
        email: normalizedEmail,
        codeHash: hashVerificationCode(normalizedEmail, code),
        purpose: resolvedPurpose,
        expiresAt: now + 10 * 60 * 1000,
        attempts: 0,
        lastSentAt: now,
      };
      saveVerificationRecords(records);
      res.json({ ok: true, message: `6-digit verification code sent to ${normalizedEmail}.` });
    } catch (err) {
      console.error('SMTP delivery error:', err instanceof Error ? err.message : 'Send failed');
      res.status(502).json({ error: 'Failed to deliver verification email. Check SMTP settings.' });
    }
  });

  // Register a password account after verifying the 6-digit code sent to Gmail
  app.post('/api/auth/register-password', (req, res) => {
    const { email, password, code, displayName, artistName, country, phone } = req.body || {};
    const normalizedEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
    const cleanCode = typeof code === 'string' ? code.trim() : '';
    const cleanPass = typeof password === 'string' ? password : '';
    const cleanName = typeof displayName === 'string' ? displayName.trim().slice(0, 100) : '';

    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (!cleanName) {
      res.status(400).json({ error: 'Full Name is required.' });
      return;
    }
    if (cleanPass.length < 8 || cleanPass.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }
    if (!/^\d{6}$/.test(cleanCode)) {
      res.status(400).json({ error: 'Enter the 6-digit verification code from your email.' });
      return;
    }

    const records = loadVerificationRecords();
    const rec = records[normalizedEmail];
    if (!rec || rec.purpose !== 'signup') {
      res.status(400).json({ error: 'Request a verification code to your email first.' });
      return;
    }
    if (Date.now() > rec.expiresAt) {
      delete records[normalizedEmail];
      saveVerificationRecords(records);
      res.status(400).json({ error: 'Verification code expired. Request a new 6-digit code.' });
      return;
    }
    if (rec.attempts >= 5) {
      delete records[normalizedEmail];
      saveVerificationRecords(records);
      res.status(429).json({ error: 'Too many failed code attempts. Request a fresh code.' });
      return;
    }
    if (!verifyStoredCode(normalizedEmail, cleanCode, rec.codeHash)) {
      rec.attempts += 1;
      saveVerificationRecords(records);
      res.status(400).json({ error: 'Incorrect 6-digit verification code.' });
      return;
    }

    const accounts = loadPasswordAccounts();
    if (accounts.some((a) => a.email === normalizedEmail)) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    delete records[normalizedEmail];
    saveVerificationRecords(records);

    const nowIso = new Date().toISOString();
    const created: PasswordAccountRecord = {
      id: `acc_${crypto.randomUUID().slice(0, 12)}`,
      email: normalizedEmail,
      displayName: cleanName,
      artistName: typeof artistName === 'string' ? artistName.trim().slice(0, 100) : '',
      country: typeof country === 'string' ? country.trim().slice(0, 80) : '',
      phone: typeof phone === 'string' ? phone.trim().slice(0, 40) : '',
      passwordHash: hashPassword(cleanPass),
      emailVerified: true,
      verifiedAt: nowIso,
      resetRequired: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso,
    };
    accounts.unshift(created);
    savePasswordAccounts(accounts);

    const sessionToken = signAccountSessionToken(created);
    res.json({ ok: true, sessionToken, account: toSafeAccountSummary(created) });
  });

  // Sign in with Email + Password
  app.post('/api/auth/login-password', (req, res) => {
    const { email, password } = req.body || {};
    const normalizedEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
    const cleanPass = typeof password === 'string' ? password : '';
    if (!normalizedEmail || !cleanPass) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const accounts = loadPasswordAccounts();
    const acc = accounts.find((a) => a.email === normalizedEmail);
    if (!acc || !verifyPassword(cleanPass, acc.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (acc.resetRequired) {
      res.status(403).json({ error: 'Password reset required by Administrator. Verify with a Gmail code to set a new password.' });
      return;
    }
    if (!acc.emailVerified) {
      res.status(403).json({ error: 'Please verify your email via the 6-digit code first.' });
      return;
    }

    acc.lastLoginAt = new Date().toISOString();
    acc.updatedAt = acc.lastLoginAt;
    savePasswordAccounts(accounts);
    const sessionToken = signAccountSessionToken(acc);
    res.json({ ok: true, sessionToken, account: toSafeAccountSummary(acc) });
  });

  // Reset password using 6-digit Gmail verification code
  app.post('/api/auth/reset-password', (req, res) => {
    const { email, code, newPassword } = req.body || {};
    const normalizedEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
    const cleanCode = typeof code === 'string' ? code.trim() : '';
    const cleanPass = typeof newPassword === 'string' ? newPassword : '';

    if (!normalizedEmail || !/^\d{6}$/.test(cleanCode)) {
      res.status(400).json({ error: 'Valid email and 6-digit verification code are required.' });
      return;
    }
    if (cleanPass.length < 8 || cleanPass.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }

    const records = loadVerificationRecords();
    const rec = records[normalizedEmail];
    if (!rec || Date.now() > rec.expiresAt || rec.attempts >= 5) {
      delete records[normalizedEmail];
      saveVerificationRecords(records);
      res.status(400).json({ error: 'Verification code missing or expired. Request a new code.' });
      return;
    }
    if (!verifyStoredCode(normalizedEmail, cleanCode, rec.codeHash)) {
      rec.attempts += 1;
      saveVerificationRecords(records);
      res.status(400).json({ error: 'Incorrect 6-digit verification code.' });
      return;
    }

    const accounts = loadPasswordAccounts();
    const acc = accounts.find((a) => a.email === normalizedEmail);
    if (!acc) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    delete records[normalizedEmail];
    saveVerificationRecords(records);

    acc.passwordHash = hashPassword(cleanPass);
    acc.emailVerified = true;
    acc.verifiedAt = acc.verifiedAt || new Date().toISOString();
    acc.resetRequired = false;
    acc.updatedAt = new Date().toISOString();
    savePasswordAccounts(accounts);
    res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
  });

  // Verify custom Bearer session token
  app.get('/api/auth/session', (req, res) => {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing session token.' });
      return;
    }
    const verified = verifyAccountSessionToken(header.slice('Bearer '.length).trim());
    if (!verified) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }
    const acc = loadPasswordAccounts().find((a) => a.id === verified.id && a.email === verified.email);
    if (!acc) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ account: toSafeAccountSummary(acc) });
  });

  // Developer Admin (iamskytheonlyone@gmail.com) account & password status overview (never returns plaintext/hashes)
  app.get('/api/admin/accounts', requireAdmin, (_req: AuthedRequest, res) => {
    res.json({
      accounts: loadPasswordAccounts().map(toSafeAccountSummary),
      smtpConfigured: isSmtpConfigured(),
    });
  });

  // Developer Admin actions: trigger Gmail verification code or require password reset
  app.post('/api/admin/accounts/action', requireAdmin, async (req: AuthedRequest, res) => {
    const { email, action } = req.body || {};
    const normalizedEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      res.status(400).json({ error: 'Valid account email is required.' });
      return;
    }

    if (action === 'require_reset') {
      const accounts = loadPasswordAccounts();
      const acc = accounts.find((a) => a.email === normalizedEmail);
      if (!acc) {
        res.status(404).json({ error: 'No password credential found for this account.' });
        return;
      }
      acc.resetRequired = true;
      acc.updatedAt = new Date().toISOString();
      savePasswordAccounts(accounts);
      res.json({ ok: true, account: toSafeAccountSummary(acc), message: `Password reset required for ${normalizedEmail}.` });
      return;
    }

    if (action === 'send_code') {
      if (!isSmtpConfigured()) {
        res.status(503).json({
          error: 'Gmail verification mailer is not configured yet. Add SMTP_USER and SMTP_PASS in Secrets.',
        });
        return;
      }
      const code = String(crypto.randomInt(100000, 1000000));
      try {
        await sendVerificationEmail(normalizedEmail, code, 'admin_verify');
        const records = loadVerificationRecords();
        records[normalizedEmail] = {
          email: normalizedEmail,
          codeHash: hashVerificationCode(normalizedEmail, code),
          purpose: 'reset',
          expiresAt: Date.now() + 10 * 60 * 1000,
          attempts: 0,
          lastSentAt: Date.now(),
        };
        saveVerificationRecords(records);
        res.json({ ok: true, message: `Verification code emailed to ${normalizedEmail}.` });
      } catch (err) {
        console.error('Admin SMTP error:', err instanceof Error ? err.message : 'Send failed');
        res.status(502).json({ error: 'Failed to send verification email via SMTP.' });
      }
      return;
    }

    res.status(400).json({ error: 'Unsupported account action.' });
  });

  // Anti-download-manager ticket + POST opaque stream endpoints (IP/UA-bound single-use ticket, XOR-masked, rate-limited)
  app.post('/api/audio/ticket', (req, res) => {
    if (isBlockedDownloadManagerRequest(req)) {
      res.status(403).json({ error: 'Download managers are not permitted.' });
      return;
    }
    if (!checkPreviewRateLimit(req, 30)) {
      res.status(429).json({ error: 'Too many preview requests. Please wait a moment.' });
      return;
    }
    const rawRef = typeof req.body?.fileRef === 'string' ? req.body.fileRef : '';
    const fileName = extractPreviewFileRef(rawRef);
    const safeFile = resolveSafePath(PREVIEW_DIR, fileName);
    if (!safeFile || !fs.existsSync(safeFile)) {
      res.status(404).json({ error: 'Preview clip not found.' });
      return;
    }
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'X-Content-Type-Options': 'nosniff',
    }).json({ ticket: signPreviewTicket(path.basename(safeFile), req) });
  });

  app.post('/api/audio/stream', async (req, res) => {
    if (isBlockedDownloadManagerRequest(req)) {
      res.status(403).json({ error: 'Download managers are not permitted.' });
      return;
    }
    if (!checkPreviewRateLimit(req, 40)) {
      res.status(429).json({ error: 'Too many preview requests. Please wait a moment.' });
      return;
    }
    const ticket = typeof req.body?.ticket === 'string' ? req.body.ticket : '';
    const fileName = verifyAndConsumePreviewTicket(ticket, req);
    if (!fileName) {
      res.status(403).json({ error: 'Preview stream token invalid or expired.' });
      return;
    }
    const safeFile = resolveSafePath(PREVIEW_DIR, fileName);
    if (!safeFile || !fs.existsSync(safeFile)) {
      res.status(404).json({ error: 'Preview clip not found.' });
      return;
    }
    await sendProtectedPreviewFile(req, res, safeFile, true);
  });

  // Block all legacy direct GET preview URLs unconditionally so no download manager can grab or replay them
  app.get('/api/audio/preview/:beatId', (req, res) => {
    const beatId = String(req.params.beatId || '').replace(/[^a-zA-Z0-9_\-]/g, '');
    if (beatId === 'probe-check' && req.method === 'HEAD') {
      res.status(200).set({
        'Content-Type': 'audio/wav',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      }).end();
      return;
    }
    res.status(403).json({ error: 'Direct download access is disabled.' });
  });

  // Public media serving for uploaded artwork
  app.get('/api/media/artwork/:fileName', (req, res) => {
    const safePath = resolveSafePath(ARTWORK_DIR, String(req.params.fileName || ''));
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Artwork not found.' });
      return;
    }
    res.sendFile(safePath);
  });

  app.get('/api/media/preview/:fileName', (_req, res) => {
    res.status(403).json({ error: 'Direct download access is disabled.' });
  });

  // Upload user Display Picture (DP) during login or profile update
  app.post('/api/media/dp', uploadStorage.single('file'), (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please select an image file.' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      res.status(400).json({ error: 'Display picture must be under 5 MB.' });
      return;
    }
    const ext = path.extname(file.originalname).toLowerCase();
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
    if (!allowedExts.includes(ext)) {
      res.status(400).json({ error: 'Only JPG, PNG, or WEBP images are supported.' });
      return;
    }
    const safeName = `dp-${crypto.randomUUID()}${ext}`;
    const dest = resolveSafePath(ARTWORK_DIR, safeName);
    if (!dest) {
      res.status(400).json({ error: 'Invalid file destination.' });
      return;
    }
    fs.writeFileSync(dest, file.buffer);
    res.json({
      fileName: safeName,
      url: `/api/media/artwork/${safeName}`,
      sizeBytes: file.size,
    });
  });

  // --- YouTube (YT) API Proxy & Studio Channel Integration ---
  interface StoredYouTubeVideo {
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
    addedBy?: string;
    addedAt?: string;
  }

  function loadStoredYoutubeVideos(): StoredYouTubeVideo[] {
    try {
      if (!fs.existsSync(YOUTUBE_VIDEOS_FILE)) return [];
      const parsed = JSON.parse(fs.readFileSync(YOUTUBE_VIDEOS_FILE, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveStoredYoutubeVideos(list: StoredYouTubeVideo[]): void {
    fs.writeFileSync(YOUTUBE_VIDEOS_FILE, JSON.stringify(list, null, 2), 'utf8');
  }

  const ALLOWED_YOUTUBE_HOSTS = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'music.youtube.com',
    'youtu.be',
  ]);

  function extractYoutubeVideoId(rawUrl: string): string | null {
    const trimmed = (rawUrl || '').trim();
    if (!trimmed) return null;
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    let parsed: URL;
    try {
      parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    } catch {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YOUTUBE_HOSTS.has(host)) return null;

    let candidate = '';
    if (host === 'youtu.be') {
      candidate = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (parsed.pathname.startsWith('/watch')) {
      candidate = parsed.searchParams.get('v') || '';
    } else if (
      parsed.pathname.startsWith('/shorts/') ||
      parsed.pathname.startsWith('/embed/') ||
      parsed.pathname.startsWith('/live/')
    ) {
      candidate = parsed.pathname.split('/').filter(Boolean)[1] || '';
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
  }

  function parseYoutubeChannelTarget(rawUrl: string): {
    channelId?: string;
    handle?: string;
    canonicalUrl: string;
  } {
    const fallbackUrl = 'https://www.youtube.com/@trapexboomin';
    const trimmed = (rawUrl || '').trim();
    if (!trimmed) {
      return { handle: '@trapexboomin', canonicalUrl: fallbackUrl };
    }
    if (trimmed.startsWith('@') && /^@[a-zA-Z0-9._-]{2,80}$/.test(trimmed)) {
      return { handle: trimmed, canonicalUrl: `https://www.youtube.com/${trimmed}` };
    }
    if (/^UC[a-zA-Z0-9_-]{20,24}$/.test(trimmed)) {
      return { channelId: trimmed, canonicalUrl: `https://www.youtube.com/channel/${trimmed}` };
    }
    try {
      const parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
      const host = parsed.hostname.toLowerCase();
      if (!ALLOWED_YOUTUBE_HOSTS.has(host) || host === 'youtu.be') {
        return { handle: '@trapexboomin', canonicalUrl: fallbackUrl };
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts[0] === 'channel' && parts[1] && /^UC[a-zA-Z0-9_-]{20,24}$/.test(parts[1])) {
        return { channelId: parts[1], canonicalUrl: `https://www.youtube.com/channel/${parts[1]}` };
      }
      if (parts[0] && parts[0].startsWith('@') && /^@[a-zA-Z0-9._-]{2,80}$/.test(parts[0])) {
        return { handle: parts[0], canonicalUrl: `https://www.youtube.com/${parts[0]}` };
      }
      if (parts[0] && ['c', 'user'].includes(parts[0]) && parts[1] && /^[a-zA-Z0-9._-]{2,80}$/.test(parts[1])) {
        return { handle: `@${parts[1]}`, canonicalUrl: `https://www.youtube.com/${parts[0]}/${parts[1]}` };
      }
      return { handle: '@trapexboomin', canonicalUrl: fallbackUrl };
    } catch {
      return { handle: '@trapexboomin', canonicalUrl: fallbackUrl };
    }
  }

  function decodeXmlEntities(input: string): string {
    return input
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&#x27;/g, "'");
  }

  function parseYoutubeAtomFeed(xml: string, fallbackAuthor: string): StoredYouTubeVideo[] {
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
    const results: StoredYouTubeVideo[] = [];
    for (const entry of entries.slice(0, 12)) {
      const idMatch = /<yt:videoId>([a-zA-Z0-9_-]{11})<\/yt:videoId>/.exec(entry);
      if (!idMatch) continue;
      const videoId = idMatch[1];
      const titleMatch = /<title>([\s\S]*?)<\/title>/.exec(entry);
      const authorMatch = /<author>\s*<name>([\s\S]*?)<\/name>/.exec(entry);
      const pubMatch = /<published>([\s\S]*?)<\/published>/.exec(entry);
      const viewsMatch = /<media:statistics[^>]*views="(\d+)"/.exec(entry);
      const thumbMatch = /<media:thumbnail[^>]*url="([^"]+)"/.exec(entry);

      results.push({
        videoId,
        title: titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : 'TRAPEX BOOMIN Beat Premiere',
        authorName: authorMatch ? decodeXmlEntities(authorMatch[1].trim()) : fallbackAuthor,
        thumbnailUrl: thumbMatch ? decodeXmlEntities(thumbMatch[1]) : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
        publishedAt: pubMatch ? pubMatch[1].trim() : undefined,
        views: viewsMatch ? viewsMatch[1] : undefined,
      });
    }
    return results;
  }

  async function resolveYoutubeVideoOembed(videoId: string): Promise<StoredYouTubeVideo> {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const embedUrl = `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
    const fallback: StoredYouTubeVideo = {
      videoId,
      title: 'TRAPEX BOOMIN Studio Video',
      authorName: 'TRAPEX BOOMIN',
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      watchUrl,
      embedUrl,
    };

    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    if (apiKey) {
      try {
        const apiRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`,
          { signal: AbortSignal.timeout(5500) }
        );
        if (apiRes.ok) {
          const data = (await apiRes.json()) as {
            items?: Array<{
              snippet?: {
                title?: string;
                channelTitle?: string;
                publishedAt?: string;
                thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
              };
              statistics?: { viewCount?: string };
            }>;
          };
          const item = data.items?.[0];
          if (item?.snippet) {
            return {
              videoId,
              title: item.snippet.title || fallback.title,
              authorName: item.snippet.channelTitle || fallback.authorName,
              thumbnailUrl:
                item.snippet.thumbnails?.high?.url ||
                item.snippet.thumbnails?.medium?.url ||
                fallback.thumbnailUrl,
              watchUrl,
              embedUrl,
              publishedAt: item.snippet.publishedAt,
              views: item.statistics?.viewCount,
            };
          }
        }
      } catch {
        // Fall through to public oEmbed
      }
    }

    try {
      const oembedRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
        { signal: AbortSignal.timeout(5500) }
      );
      if (oembedRes.ok) {
        const meta = (await oembedRes.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        return {
          videoId,
          title: meta.title || fallback.title,
          authorName: meta.author_name || fallback.authorName,
          thumbnailUrl: meta.thumbnail_url || fallback.thumbnailUrl,
          watchUrl,
          embedUrl,
        };
      }
    } catch {
      // Return clean YouTube thumbnail fallback
    }
    return fallback;
  }

  const youtubeFeedCache = new Map<
    string,
    {
      expiresAt: number;
      mode: 'youtube_data_api_v3' | 'youtube_public_feed' | 'pinned_only';
      channel: {
        channelId: string;
        title: string;
        handle: string;
        channelUrl: string;
        avatarUrl?: string;
        subscriberCount?: string;
        videoCount?: string;
      };
      channelVideos: StoredYouTubeVideo[];
    }
  >();

  // Public YouTube (YT) channel feed + pinned studio videos
  app.get('/api/youtube/feed', async (req, res) => {
    const rawChannelUrl = typeof req.query.channelUrl === 'string' ? req.query.channelUrl : '';
    const forceRefresh = req.query.refresh === '1';
    const target = parseYoutubeChannelTarget(rawChannelUrl);
    const cacheKey = target.channelId || target.handle || target.canonicalUrl;
    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    const pinnedVideos = loadStoredYoutubeVideos().map((v) => ({ ...v, isPinned: true }));

    const cached = !forceRefresh ? youtubeFeedCache.get(cacheKey) : undefined;
    if (cached && cached.expiresAt > Date.now()) {
      const seen = new Set(pinnedVideos.map((v) => v.videoId));
      const merged = [...pinnedVideos, ...cached.channelVideos.filter((v) => !seen.has(v.videoId))];
      res.json({
        ok: true,
        mode: cached.mode,
        apiKeyConfigured: Boolean(apiKey),
        channel: cached.channel,
        pinnedVideos,
        videos: merged,
      });
      return;
    }

    let channelSummary = {
      channelId: target.channelId || '',
      title: 'TRAPEX BOOMIN',
      handle: target.handle || '@trapexboomin',
      channelUrl: target.canonicalUrl,
      avatarUrl: '',
      subscriberCount: undefined as string | undefined,
      videoCount: undefined as string | undefined,
    };
    let channelVideos: StoredYouTubeVideo[] = [];
    let mode: 'youtube_data_api_v3' | 'youtube_public_feed' | 'pinned_only' = 'pinned_only';

    // Path 1: Official YouTube Data API v3 when YOUTUBE_API_KEY is configured
    if (apiKey) {
      try {
        const lookupParam = target.channelId
          ? `id=${encodeURIComponent(target.channelId)}`
          : `forHandle=${encodeURIComponent((target.handle || '@trapexboomin').replace(/^@/, ''))}`;
        const chRes = await fetch(
          `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&${lookupParam}&key=${encodeURIComponent(apiKey)}`,
          { signal: AbortSignal.timeout(6500) }
        );
        if (chRes.ok) {
          const chData = (await chRes.json()) as {
            items?: Array<{
              id?: string;
              snippet?: {
                title?: string;
                customUrl?: string;
                thumbnails?: { high?: { url?: string }; default?: { url?: string } };
              };
              statistics?: { subscriberCount?: string; videoCount?: string };
              contentDetails?: { relatedPlaylists?: { uploads?: string } };
            }>;
          };
          const ch = chData.items?.[0];
          if (ch?.id) {
            channelSummary = {
              channelId: ch.id,
              title: ch.snippet?.title || channelSummary.title,
              handle: ch.snippet?.customUrl || channelSummary.handle,
              channelUrl: target.canonicalUrl,
              avatarUrl: ch.snippet?.thumbnails?.high?.url || ch.snippet?.thumbnails?.default?.url || '',
              subscriberCount: ch.statistics?.subscriberCount,
              videoCount: ch.statistics?.videoCount,
            };
            const uploadsId = ch.contentDetails?.relatedPlaylists?.uploads;
            if (uploadsId) {
              const plRes = await fetch(
                `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=8&playlistId=${encodeURIComponent(uploadsId)}&key=${encodeURIComponent(apiKey)}`,
                { signal: AbortSignal.timeout(6500) }
              );
              if (plRes.ok) {
                const plData = (await plRes.json()) as {
                  items?: Array<{
                    snippet?: {
                      resourceId?: { videoId?: string };
                      title?: string;
                      channelTitle?: string;
                      publishedAt?: string;
                      thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
                    };
                  }>;
                };
                channelVideos = (plData.items || [])
                  .map((item) => {
                    const vid = item.snippet?.resourceId?.videoId || '';
                    if (!/^[a-zA-Z0-9_-]{11}$/.test(vid)) return null;
                    return {
                      videoId: vid,
                      title: item.snippet?.title || 'TRAPEX BOOMIN Beat',
                      authorName: item.snippet?.channelTitle || channelSummary.title,
                      thumbnailUrl:
                        item.snippet?.thumbnails?.high?.url ||
                        item.snippet?.thumbnails?.medium?.url ||
                        `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                      watchUrl: `https://www.youtube.com/watch?v=${vid}`,
                      embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?rel=0`,
                      publishedAt: item.snippet?.publishedAt,
                    } as StoredYouTubeVideo;
                  })
                  .filter((x): x is StoredYouTubeVideo => x !== null);
              }
            }
            mode = 'youtube_data_api_v3';
          }
        }
      } catch {
        // Fall through to public Atom feed
      }
    }

    // Path 2: Zero-config public YouTube channel lookup + official Atom feed
    if (mode !== 'youtube_data_api_v3') {
      try {
        let resolvedChannelId = target.channelId || '';
        if (!resolvedChannelId) {
          const pageRes = await fetch(target.canonicalUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; TRAPEXBOOMIN/1.0)',
              'Accept-Language': 'en-US,en;q=0.9',
            },
            signal: AbortSignal.timeout(5500),
          });
          if (pageRes.ok) {
            const html = await pageRes.text();
            const cidMatch =
              /"externalId":"(UC[a-zA-Z0-9_-]{20,24})"/.exec(html) ||
              /channel_id=(UC[a-zA-Z0-9_-]{20,24})/.exec(html);
            if (cidMatch) resolvedChannelId = cidMatch[1];
            const ogTitle = /<meta property="og:title" content="([^"]+)"/.exec(html);
            const ogImage = /<meta property="og:image" content="([^"]+)"/.exec(html);
            if (ogTitle) channelSummary.title = decodeXmlEntities(ogTitle[1]);
            if (ogImage) channelSummary.avatarUrl = decodeXmlEntities(ogImage[1]);
          }
        }
        if (resolvedChannelId) {
          channelSummary.channelId = resolvedChannelId;
          const feedRes = await fetch(
            `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(resolvedChannelId)}`,
            { signal: AbortSignal.timeout(5500) }
          );
          if (feedRes.ok) {
            const xml = await feedRes.text();
            channelVideos = parseYoutubeAtomFeed(xml, channelSummary.title);
            mode = 'youtube_public_feed';
          }
        }
      } catch {
        // Keep pinned_only gracefully
      }
    }

    youtubeFeedCache.set(cacheKey, {
      expiresAt: Date.now() + 5 * 60 * 1000,
      mode,
      channel: channelSummary,
      channelVideos,
    });

    const seen = new Set(pinnedVideos.map((v) => v.videoId));
    const merged = [...pinnedVideos, ...channelVideos.filter((v) => !seen.has(v.videoId))];
    res.json({
      ok: true,
      mode,
      apiKeyConfigured: Boolean(apiKey),
      channel: channelSummary,
      pinnedVideos,
      videos: merged,
    });
  });

  // Resolve a single YouTube video URL safely via oEmbed / Data API
  app.get('/api/youtube/oembed', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const videoId = extractYoutubeVideoId(rawUrl);
    if (!videoId) {
      res.status(400).json({ error: 'Enter a valid YouTube video or Shorts URL.' });
      return;
    }
    const video = await resolveYoutubeVideoOembed(videoId);
    res.json({ ok: true, video });
  });

  // Admin / Approved Producer: Pin a YouTube video inside the TRAPEX BOOMIN site
  app.post('/api/youtube/videos', requireAdmin, async (req: AuthedRequest, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const beatId = typeof req.body?.beatId === 'string' ? req.body.beatId.trim().slice(0, 128) : '';
    const videoId = extractYoutubeVideoId(rawUrl);
    if (!videoId) {
      res.status(400).json({ error: 'Please paste a valid YouTube watch, youtu.be, or Shorts link.' });
      return;
    }
    const resolved = await resolveYoutubeVideoOembed(videoId);
    const list = loadStoredYoutubeVideos().filter((v) => v.videoId !== videoId);
    const nextItem: StoredYouTubeVideo = {
      ...resolved,
      beatId: beatId || undefined,
      isPinned: true,
      addedBy: (req.user?.email || '').toLowerCase(),
      addedAt: new Date().toISOString(),
    };
    const updated = [nextItem, ...list].slice(0, 24);
    saveStoredYoutubeVideos(updated);
    youtubeFeedCache.clear();
    res.json({ ok: true, video: nextItem, pinnedVideos: updated });
  });

  // Admin / Approved Producer: Remove a pinned YouTube video
  app.delete('/api/youtube/videos/:videoId', requireAdmin, (req: AuthedRequest, res) => {
    const videoId = String(req.params.videoId || '');
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid YouTube video ID.' });
      return;
    }
    const updated = loadStoredYoutubeVideos().filter((v) => v.videoId !== videoId);
    saveStoredYoutubeVideos(updated);
    youtubeFeedCache.clear();
    res.json({ ok: true, pinnedVideos: updated });
  });

  // Producer & Developer Admin file upload (full MP3/WAV masters stored privately; previews clipped to 30s)
  app.post('/api/admin/upload', requireAdmin, (req: AuthedRequest, res) => {
    uploadStorage.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        const errCode = (uploadErr as { code?: string })?.code;
        if (errCode === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ error: 'File exceeds the 120 MB upload limit.' });
          return;
        }
        res.status(400).json({ error: 'Could not process uploaded file.' });
        return;
      }

      const file = req.file;
      const assetType = String(req.body?.assetType || '');
      const alsoUseAsPreview = String(req.body?.alsoUseAsPreview || '') === '1';
      if (!file) {
        res.status(400).json({ error: 'No file attached.' });
        return;
      }

      const ext = resolveUploadExtension(file.originalname, file.mimetype);
      const targetConfig: Record<string, { dir: string; exts: string[]; publicPrefix?: string }> = {
        preview: { dir: PREVIEW_DIR, exts: ['.mp3', '.wav'], publicPrefix: '/api/media/preview/' },
        mp3: { dir: MASTERS_DIR, exts: ['.mp3', '.wav'] },
        wav: { dir: MASTERS_DIR, exts: ['.wav'] },
        stems: { dir: STEMS_DIR, exts: ['.zip', '.wav'] },
        artwork: { dir: ARTWORK_DIR, exts: ['.jpg', '.jpeg', '.png', '.webp'], publicPrefix: '/api/media/artwork/' },
      };
      const cfg = targetConfig[assetType];
      if (!cfg || !cfg.exts.includes(ext)) {
        const expected = cfg ? cfg.exts.join(', ').toUpperCase() : 'valid asset';
        res.status(400).json({
          error: `Unsupported file format (${ext || 'unknown'}). Please upload ${expected} for ${assetType}.`,
        });
        return;
      }

      let safeName = `${assetType}-${crypto.randomUUID()}${ext}`;
      let dest = resolveSafePath(cfg.dir, safeName);
      if (!dest) {
        res.status(400).json({ error: 'Invalid destination path.' });
        return;
      }

      fs.writeFileSync(dest, file.buffer);

      // For uploaded preview files, automatically transcode & cap at 30s with fade-out via ffmpeg
      if (assetType === 'preview' && FFMPEG_AVAILABLE) {
        const trimmedName = `preview-${crypto.randomUUID()}.mp3`;
        const trimmedDest = resolveSafePath(PREVIEW_DIR, trimmedName);
        if (trimmedDest) {
          const ok = await createTrimmedPreviewWithFfmpeg(dest, trimmedDest, 30);
          if (ok) {
            try { fs.unlinkSync(dest); } catch { /* ignore cleanup error */ }
            safeName = trimmedName;
            dest = trimmedDest;
          }
        }
      }

      let previewFileName = '';
      let publicUrl = cfg.publicPrefix ? `${cfg.publicPrefix}${safeName}` : '';

      // Generate a separate trimmed 30s preview clip when uploading a master — never copy the full file publicly
      if ((assetType === 'wav' || assetType === 'mp3') && alsoUseAsPreview && FFMPEG_AVAILABLE) {
        const candidateName = `preview-${crypto.randomUUID()}.mp3`;
        const previewDest = resolveSafePath(PREVIEW_DIR, candidateName);
        if (previewDest) {
          const ok = await createTrimmedPreviewWithFfmpeg(dest, previewDest, 30);
          if (ok) {
            previewFileName = candidateName;
            publicUrl = `/api/media/preview/${candidateName}`;
          }
        }
      }

      const finalStat = fs.existsSync(dest) ? fs.statSync(dest) : null;
      res.json({
        fileName: safeName,
        previewFileName: previewFileName || (assetType === 'preview' ? safeName : ''),
        url: publicUrl,
        sizeBytes: finalStat ? finalStat.size : file.size,
        mimeType: assetType === 'preview' ? getAudioMimeType(safeName) : (file.mimetype || getAudioMimeType(safeName)),
        format: path.extname(safeName).replace('.', '').toUpperCase(),
      });
    });
  });

  // Contact form submission endpoint (accepts guest and authenticated inquiries safely)
  app.post('/api/contact', (req, res) => {
    const { name, email, subject, message } = req.body || {};
    if (
      typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 120 ||
      typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof subject !== 'string' || subject.trim().length < 1 || subject.trim().length > 160 ||
      typeof message !== 'string' || message.trim().length < 5 || message.trim().length > 2500
    ) {
      res.status(400).json({ error: 'Please complete all required contact fields accurately.' });
      return;
    }
    const messagesFile = path.join(DATA_DIR, 'contact-messages.json');
    const entry = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim(),
      email: email.trim(),
      subject: subject.trim(),
      message: message.trim(),
      createdAt: new Date().toISOString(),
    };
    let existing: unknown[] = [];
    try {
      if (fs.existsSync(messagesFile)) existing = JSON.parse(fs.readFileSync(messagesFile, 'utf8'));
    } catch {
      existing = [];
    }
    existing.unshift(entry);
    fs.writeFileSync(messagesFile, JSON.stringify(existing.slice(0, 200), null, 2), 'utf8');
    res.json({ ok: true, id: entry.id });
  });

  // Developer/Admin cashier registry synchronization
  app.post('/api/admin/cashiers', requireAdmin, (req: AuthedRequest, res) => {
    const { action, email, displayName, isActive, cashiers } = req.body || {};
    if (action === 'sync' && Array.isArray(cashiers)) {
      const cleaned: ApprovedCashierRecord[] = cashiers
        .filter((c: { email?: unknown }) => typeof c?.email === 'string' && c.email.includes('@'))
        .map((c: { email: string; displayName?: string; isActive?: boolean }) => ({
          email: c.email.toLowerCase().trim(),
          displayName: String(c.displayName || c.email).trim().slice(0, 120),
          isActive: Boolean(c.isActive),
        }));
      saveApprovedCashiers(cleaned);
      res.json({ ok: true, count: cleaned.length });
      return;
    }

    const normalizedEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      res.status(400).json({ error: 'Valid cashier email address is required.' });
      return;
    }

    const current = loadApprovedCashiers();
    if (action === 'remove') {
      const updated = current.filter((c) => c.email !== normalizedEmail);
      saveApprovedCashiers(updated);
      res.json({ ok: true, cashiers: updated });
      return;
    }

    const nextList = current.filter((c) => c.email !== normalizedEmail);
    nextList.push({
      email: normalizedEmail,
      displayName: typeof displayName === 'string' && displayName.trim() ? displayName.trim().slice(0, 120) : normalizedEmail,
      isActive: isActive !== false,
    });
    saveApprovedCashiers(nextList);
    res.json({ ok: true, cashiers: nextList });
  });

  // Developer/Admin Main & Backup Producer registry synchronization
  app.post('/api/admin/producers', requireAdmin, (req: AuthedRequest, res) => {
    const { action, email, displayName, roleType, isActive, producers } = req.body || {};
    if (action === 'sync' && Array.isArray(producers)) {
      const cleaned: ApprovedProducerRecord[] = producers
        .filter((p: { email?: unknown }) => typeof p?.email === 'string' && p.email.includes('@'))
        .map((p: { email: string; displayName?: string; roleType?: string; isActive?: boolean }) => ({
          email: p.email.toLowerCase().trim(),
          displayName: String(p.displayName || p.email).trim().slice(0, 120),
          roleType: p.roleType === 'backup' ? 'backup' : 'main',
          isActive: Boolean(p.isActive),
        }));
      saveApprovedProducers(cleaned);
      res.json({ ok: true, count: cleaned.length });
      return;
    }

    const normalizedEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      res.status(400).json({ error: 'Valid producer email address is required.' });
      return;
    }

    const current = loadApprovedProducers();
    if (action === 'remove') {
      const updated = current.filter((p) => p.email !== normalizedEmail);
      saveApprovedProducers(updated);
      res.json({ ok: true, producers: updated });
      return;
    }

    const nextList = current.filter((p) => p.email !== normalizedEmail);
    nextList.push({
      email: normalizedEmail,
      displayName: typeof displayName === 'string' && displayName.trim() ? displayName.trim().slice(0, 120) : normalizedEmail,
      roleType: roleType === 'backup' ? 'backup' : 'main',
      isActive: isActive !== false,
    });
    saveApprovedProducers(nextList);
    res.json({ ok: true, producers: nextList });
  });

  // Developer Admin: clear server-side verified order receipts to start live business
  app.post('/api/admin/orders/reset', requireAdmin, (req: AuthedRequest, res) => {
    const confirmText = typeof req.body?.confirm === 'string' ? req.body.confirm.trim() : '';
    if (confirmText !== 'RESET') {
      res.status(400).json({ error: 'Confirmation text RESET is required.' });
      return;
    }
    try {
      const existing = loadVerifiedReceipts();
      const clearedCount = Object.keys(existing).length;
      fs.writeFileSync(VERIFIED_ORDERS_FILE, JSON.stringify({}, null, 2), 'utf8');
      res.json({ ok: true, clearedCount });
    } catch {
      res.status(500).json({ error: 'Failed to clear verified order receipts.' });
    }
  });

  // Manual payment verification by an approved Cashier or Developer Admin
  app.post('/api/cashier/verify-order', requireCashierOrAdmin, (req: AuthedRequest, res) => {
    const { orderId, userId, paymentProvider, paymentReference, amount, currency, items } = req.body || {};
    if (
      typeof orderId !== 'string' || !orderId.trim() ||
      typeof userId !== 'string' || !userId.trim() ||
      (paymentReference !== undefined && typeof paymentReference !== 'string') ||
      !Array.isArray(items) || items.length === 0
    ) {
      res.status(400).json({ error: 'Order ID, customer ID, and order items are required.' });
      return;
    }

    const cleanOrderId = orderId.trim();
    const cleanRef =
      typeof paymentReference === 'string' && paymentReference.trim().length > 0
        ? paymentReference.trim().slice(0, 200)
        : `CONFIRMED-${cleanOrderId.slice(-6).toUpperCase()}`;

    const receipt: VerifiedOrderReceipt = {
      orderId: cleanOrderId,
      userId: userId.trim(),
      provider: String(paymentProvider || 'mobile_money'),
      paymentReference: cleanRef,
      amount: Number(amount) || 0,
      currency: currency === 'UGX' ? 'UGX' : 'USD',
      items: items.map((i: { beatId: string; tierKey: string; beatTitle?: string }) => ({
        beatId: String(i.beatId),
        tierKey: String(i.tierKey),
        beatTitle: String(i.beatTitle || ''),
      })),
      approvedBy: req.user?.email || ADMIN_EMAIL,
      verifiedAt: new Date().toISOString(),
    };

    saveVerifiedReceipt(receipt);
    const verificationToken = signVerificationToken(receipt);
    res.json({
      verified: true,
      paymentReference: receipt.paymentReference,
      verificationToken,
      approvedBy: receipt.approvedBy,
    });
  });

  // Secure verified beat download vault (enforces Firebase Auth + cryptographic payment verification receipt)
  app.post('/api/downloads/file', requireAuth, (req: AuthedRequest, res) => {
    const { orderId, beatId, format, verificationToken, beatMeta } = req.body || {};
    if (typeof orderId !== 'string' || typeof beatId !== 'string' || !['mp3', 'wav', 'stems'].includes(format)) {
      res.status(400).json({ error: 'Invalid download request.' });
      return;
    }

    const tokenReceipt = verifyVerificationToken(String(verificationToken || ''));
    const storedReceipt = loadVerifiedReceipts()[orderId];
    const receipt = tokenReceipt || storedReceipt;

    if (!receipt || receipt.orderId !== orderId || receipt.userId !== req.user!.uid) {
      res.status(403).json({ error: 'Payment verification proof required before downloading purchased masters.' });
      return;
    }

    const purchasedItem = receipt.items.find((item) => item.beatId === beatId);
    if (!purchasedItem) {
      res.status(403).json({ error: 'This beat was not included in the verified order.' });
      return;
    }
    const allowedFormats = TIER_FORMATS[purchasedItem.tierKey] || ['mp3'];
    if (!allowedFormats.includes(format)) {
      res.status(403).json({ error: `Your license tier (${purchasedItem.tierKey}) does not include ${format.toUpperCase()} files.` });
      return;
    }

    const safeTitle = String(beatMeta?.title || purchasedItem.beatTitle || beatId)
      .replace(/[^a-zA-Z0-9_\- ]/g, '')
      .trim()
      .replace(/\s+/g, '_');

    // Check if Admin uploaded a custom master or stem file
    if (format === 'wav') {
      if (typeof beatMeta?.wavFileName === 'string' && beatMeta.wavFileName) {
        const customWav = resolveSafePath(MASTERS_DIR, beatMeta.wavFileName);
        if (customWav && fs.existsSync(customWav)) {
          res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}_TRAPEX_BOOMIN_MASTER.wav"`);
          res.setHeader('Content-Type', 'audio/wav');
          res.sendFile(customWav);
          return;
        }
      }
      if (typeof beatMeta?.mp3FileName === 'string' && beatMeta.mp3FileName.toLowerCase().endsWith('.wav')) {
        const previewWav = resolveSafePath(PREVIEW_DIR, beatMeta.mp3FileName);
        if (previewWav && fs.existsSync(previewWav)) {
          res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}_TRAPEX_BOOMIN_MASTER.wav"`);
          res.setHeader('Content-Type', 'audio/wav');
          res.sendFile(previewWav);
          return;
        }
      }
    }
    if (format === 'stems' && typeof beatMeta?.stemFileName === 'string' && beatMeta.stemFileName) {
      const customStem = resolveSafePath(STEMS_DIR, beatMeta.stemFileName);
      if (customStem && fs.existsSync(customStem)) {
        res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}_TRAPEX_BOOMIN_STEMS${path.extname(customStem)}"`);
        res.sendFile(customStem);
        return;
      }
    }
    if (format === 'mp3' && typeof beatMeta?.mp3FileName === 'string' && beatMeta.mp3FileName) {
      const privateMasterMp3 = resolveSafePath(MASTERS_DIR, beatMeta.mp3FileName);
      const legacyPreviewMp3 = resolveSafePath(PREVIEW_DIR, beatMeta.mp3FileName);
      const customMp3 =
        privateMasterMp3 && fs.existsSync(privateMasterMp3)
          ? privateMasterMp3
          : legacyPreviewMp3 && fs.existsSync(legacyPreviewMp3)
            ? legacyPreviewMp3
            : null;
      if (customMp3) {
        const ext = path.extname(customMp3).toLowerCase() === '.wav' ? '.wav' : '.mp3';
        res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}_TRAPEX_BOOMIN${ext}"`);
        res.setHeader('Content-Type', getAudioMimeType(customMp3));
        res.sendFile(customMp3);
        return;
      }
    }

    const baseSpec = DEFAULT_AUDIO_CATALOG[beatId] || {
      id: beatId,
      title: String(beatMeta?.title || 'TRAPEX BOOMIN Beat'),
      genre: String(beatMeta?.genre || 'Trap'),
      bpm: Number(beatMeta?.bpm) || 140,
      musicalKey: String(beatMeta?.musicalKey || 'C# Minor'),
      durationSec: 24,
    };

    if (format === 'stems') {
      const drums = synthesizeBeatWav(baseSpec, 'drums', 20);
      const bass = synthesizeBeatWav(baseSpec, 'bass808', 20);
      const melody = synthesizeBeatWav(baseSpec, 'melody', 20);
      const fullMix = synthesizeBeatWav(baseSpec, 'full', 20);
      const readme = Buffer.from(
        `TRAPEX BOOMIN — TRACKOUT STEMS\nTrack: ${baseSpec.title}\nBPM: ${baseSpec.bpm} | Key: ${baseSpec.musicalKey}\nOrder ID: ${orderId}\nPayment Ref: ${receipt.paymentReference}\n`,
        'utf8'
      );
      const zipBuf = createZipArchive([
        { name: `${safeTitle}_01_Drums_Stem.wav`, data: drums },
        { name: `${safeTitle}_02_808_Bass_Stem.wav`, data: bass },
        { name: `${safeTitle}_03_Melody_Synths_Stem.wav`, data: melody },
        { name: `${safeTitle}_04_Full_Master_Ref.wav`, data: fullMix },
        { name: 'TRAPEX_BOOMIN_README.txt', data: readme },
      ]);
      res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}_TRAPEX_BOOMIN_STEMS.zip"`);
      res.setHeader('Content-Type', 'application/zip');
      res.send(zipBuf);
      return;
    }

    const wavMaster = synthesizeBeatWav(baseSpec, 'full', 24);
    const ext = format === 'wav' ? 'wav' : 'wav';
    res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}_TRAPEX_BOOMIN_${format.toUpperCase()}.${ext}"`);
    res.setHeader('Content-Type', 'audio/wav');
    res.send(wavMaster);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(3000, '0.0.0.0', () => {
    console.log('TRAPEX BOOMIN server running on http://0.0.0.0:3000');
  });
}

startServer();
