import { Hono } from 'hono';
import type { Context } from 'hono';
import {
  ENTRY_ORDER,
  PACIFIC_TIME_ZONE,
  isEntryType,
  type DayLog,
  type Entry,
  type EntryType,
  type WeekResponse,
} from '../shared/types';

export interface Env {
  DB: D1Database;
  FILES?: R2Bucket;
  ASSETS: Fetcher;
  ADMIN_PASSCODE?: string;
  SESSION_SECRET?: string;
  DEV_ORIGIN?: string;
  RESEND_API_KEY?: string;
}

type AppEnv = { Bindings: Env };

const COOKIE_NAME = 'manqi_admin';
const SESSION_DAYS = 30;
const LOGIN_WINDOW_SECONDS = 15 * 60;
const LOGIN_MAX_ATTEMPTS = 8;
const RUB_WINDOW_SECONDS = 60;
const RUB_MAX_PER_WINDOW = 25;
const RUB_EMAIL_COOLDOWN_MS = 3000;
const RESEND_API_URL = 'https://api.resend.com/emails';
const HEAD_RUB_EMAIL_TO = 'yao1mqz@gmail.com';
const HEAD_RUB_EMAIL_FROM = 'yao1mqz@gmail.com';
const RESEND_TEST_SENDER = 'onboarding@resend.dev';
const HEAD_RUB_EMAIL_SUBJECT = 'you got a head rub!';
const HEAD_RUB_EMAIL_BODY = 'you got a head rub!';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS entries (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('water', 'wheel', 'food', 'sleep', 'work', 'feeling')),
    title TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    rating INTEGER CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
    occurred_at TEXT NOT NULL,
    local_date TEXT NOT NULL,
    week_start TEXT NOT NULL,
    created_at TEXT NOT NULL,
    photo_key TEXT
  )`,
  'CREATE INDEX IF NOT EXISTS idx_entries_week ON entries (week_start, local_date, occurred_at)',
  'CREATE INDEX IF NOT EXISTS idx_entries_date ON entries (local_date, occurred_at)',
  `CREATE TABLE IF NOT EXISTS head_rubs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    window_start INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS email_cooldowns (
    name TEXT PRIMARY KEY,
    last_attempt_ms INTEGER NOT NULL
  )`,
];

interface EntryRow {
  id: string;
  type: EntryType;
  title: string;
  details: string;
  rating: number | null;
  occurred_at: string;
  local_date: string;
  week_start: string;
  photo_key: string | null;
}

let schemaReady: Promise<void> | null = null;

function ensureSchema(env: Env): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      await env.DB.batch(SCHEMA.map((statement) => env.DB.prepare(statement)));
      const columns = await env.DB.prepare('PRAGMA table_info(entries)').all<{ name: string }>();
      if (!(columns.results || []).some((column) => column.name === 'photo_key')) {
        try {
          await env.DB.prepare('ALTER TABLE entries ADD COLUMN photo_key TEXT').run();
        } catch (error) {
          if (!String(error).toLowerCase().includes('duplicate column')) throw error;
        }
      }
    })().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string): Uint8Array | null {
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function getCookie(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return rest.join('=');
  }
  return null;
}

function isSameOrigin(c: Context<AppEnv>): boolean {
  const origin = c.req.header('origin');
  if (!origin) return true;
  // Set only in local development. A local proxy changes the host and scheme.
  if (c.env.DEV_ORIGIN && origin === c.env.DEV_ORIGIN) return true;
  try {
    return new URL(origin).origin === new URL(c.req.url).origin;
  } catch {
    return false;
  }
}

function requestIsSecure(c: Context<AppEnv>): boolean {
  return new URL(c.req.url).protocol === 'https:';
}

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a[i] ^ b[i];
  return difference === 0;
}

async function passcodeMatches(env: Env, input: string): Promise<boolean> {
  if (!env.ADMIN_PASSCODE) return false;
  const [a, b] = await Promise.all([sha256(input), sha256(env.ADMIN_PASSCODE)]);
  return bytesEqual(a, b);
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

async function createSession(env: Env): Promise<string> {
  const expires = Math.floor(Date.now() / 1000) + SESSION_DAYS * 24 * 60 * 60;
  const payload = toBase64Url(encoder.encode(JSON.stringify({ exp: expires, v: 1 })));
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(env.SESSION_SECRET as string), encoder.encode(payload));
  return `${payload}.${toBase64Url(new Uint8Array(signature))}`;
}

async function verifySession(env: Env, token: string | null): Promise<boolean> {
  if (!token || !env.SESSION_SECRET) return false;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return false;
  const signatureBytes = fromBase64Url(signature);
  if (!signatureBytes) return false;
  try {
    const valid = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(env.SESSION_SECRET),
      signatureBytes,
      encoder.encode(payload),
    );
    if (!valid) return false;
    const payloadBytes = fromBase64Url(payload);
    if (!payloadBytes) return false;
    const parsed = JSON.parse(new TextDecoder().decode(payloadBytes)) as { exp?: unknown };
    return typeof parsed.exp === 'number' && parsed.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function sessionCookie(token: string, secure: boolean, maxAgeSeconds: number): string {
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}

async function isAdmin(c: Context<AppEnv>): Promise<boolean> {
  return verifySession(c.env, getCookie(c.req.header('cookie'), COOKIE_NAME));
}

async function requireAdmin(c: Context<AppEnv>, next: () => Promise<void>): Promise<Response | void> {
  if (!(await isAdmin(c))) return c.json({ error: 'Please sign in again.' }, 401);
  await next();
}

async function rateLimitKey(env: Env, c: Context<AppEnv>, scope: string): Promise<string> {
  const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
  const ip = c.req.header('cf-connecting-ip') || forwarded || 'local';
  const digest = await sha256(`${env.SESSION_SECRET || 'rate'}:${scope}:${ip}`);
  return `${scope}:${toBase64Url(digest)}`;
}

async function takeRateLimit(
  env: Env,
  key: string,
  max: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; retryAfter: number }> {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare('SELECT count, window_start FROM rate_limits WHERE key = ?')
    .bind(key)
    .first<{ count: number; window_start: number }>();

  if (!row || now - row.window_start >= windowSeconds) {
    await env.DB.prepare(
      'INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start',
    )
      .bind(key, now)
      .run();
    return { allowed: true, retryAfter: 0 };
  }

  if (row.count >= max) {
    return { allowed: false, retryAfter: Math.max(1, row.window_start + windowSeconds - now) };
  }

  await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').bind(key).run();
  return { allowed: true, retryAfter: 0 };
}

/**
 * Claims the single global 3-second email slot in D1. The conditional upsert
 * is atomic, so fast taps from several tabs still send at most one email.
 */
async function claimHeadRubEmailSlot(env: Env, nowMs: number): Promise<boolean> {
  const result = await env.DB.prepare(
    `INSERT INTO email_cooldowns (name, last_attempt_ms) VALUES ('head-rub', ?)
     ON CONFLICT(name) DO UPDATE SET last_attempt_ms = excluded.last_attempt_ms
     WHERE email_cooldowns.last_attempt_ms <= ?`,
  )
    .bind(nowMs, nowMs - RUB_EMAIL_COOLDOWN_MS)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

export function buildHeadRubEmail(from: string) {
  return {
    from,
    to: [HEAD_RUB_EMAIL_TO],
    subject: HEAD_RUB_EMAIL_SUBJECT,
    text: HEAD_RUB_EMAIL_BODY,
  };
}

async function postResendEmail(apiKey: string, from: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    return await fetch(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'manqi-daylog/1.0',
      },
      body: JSON.stringify(buildHeadRubEmail(from)),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function sendHeadRubEmail(apiKey: string): Promise<void> {
  try {
    const response = await postResendEmail(apiKey, HEAD_RUB_EMAIL_FROM);
    if (response.ok) return;

    // Resend free accounts without a verified domain reject a Gmail sender.
    // Fall back to Resend's test sender, which may write to the account owner's address.
    if (response.status === 403) {
      const fallback = await postResendEmail(apiKey, RESEND_TEST_SENDER);
      if (!fallback.ok) console.error('Head-rub email failed after test sender fallback', fallback.status);
      return;
    }
    console.error('Head-rub email failed', response.status);
  } catch (error) {
    console.error('Head-rub email failed', error instanceof Error ? error.name : 'network error');
  }
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

const pacificDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: PACIFIC_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function localDateKey(date: Date): string {
  const parts = pacificDateFormatter.formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function dateKeyToUtc(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

function addDaysKey(dateKey: string, days: number): string {
  const date = dateKeyToUtc(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekStartForDateKey(dateKey: string): string {
  const day = dateKeyToUtc(dateKey).getUTCDay();
  return addDaysKey(dateKey, -day);
}

function timeLabel(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
    .format(new Date(iso))
    .replace(/\u202f/g, ' ');
}

function nowParts(): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PACIFIC_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const hour = Number(parts.find((part) => part.type === 'hour')?.value || 0) % 24;
  const minute = Number(parts.find((part) => part.type === 'minute')?.value || 0);
  return { hour, minute };
}

function mapEntry(row: EntryRow): Entry {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    details: row.details,
    rating: row.rating,
    occurredAt: row.occurred_at,
    localDate: row.local_date,
    weekStart: row.week_start,
    timeLabel: timeLabel(row.occurred_at),
    photoUrl: mediaUrl(row.photo_key),
  };
}

async function readJson(c: Context<AppEnv>): Promise<Record<string, unknown> | null> {
  try {
    const body = await c.req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readOptionalText(value: unknown, max: number): { ok: true; value: string } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, value: '' };
  if (typeof value !== 'string') return { ok: false };
  const trimmed = value.trim();
  if (trimmed.length > max) return { ok: false };
  return { ok: true, value: trimmed };
}

type EntryInput =
  | { ok: true; type: EntryType; title: string; details: string; rating: number | null }
  | { ok: false; error: string };

function validateEntry(body: Record<string, unknown>): EntryInput {
  if (!isEntryType(body.type)) return { ok: false, error: 'Please pick an entry type.' };
  const type = body.type;
  const titleResult = readOptionalText(body.title, 160);
  const detailsResult = readOptionalText(body.details, 600);
  if (!titleResult.ok) return { ok: false, error: 'That text is too long.' };
  if (!detailsResult.ok) return { ok: false, error: 'That text is too long.' };
  const title = titleResult.value;
  const details = detailsResult.value;

  if (type === 'sleep') {
    return { ok: true, type, title: '', details: '', rating: null };
  }

  if (type === 'water') {
    if (!title) return { ok: false, error: 'Tell me what you drank.' };
    if (title.length > 80) return { ok: false, error: 'Keep the drink name under 80 letters.' };
    return { ok: true, type, title, details: '', rating: null };
  }

  if (type === 'wheel') {
    if (!title) return { ok: false, error: 'Tell me what you are on your way to do.' };
    if (title.length > 120) return { ok: false, error: 'Keep the wheel note under 120 letters.' };
    return { ok: true, type, title, details: '', rating: null };
  }

  if (type === 'work') {
    if (!title) return { ok: false, error: 'Tell me what you did.' };
    if (title.length > 140) return { ok: false, error: 'Keep the table note under 140 letters.' };
    if (details.length > 80) return { ok: false, error: 'Keep the time note under 80 letters.' };
    return { ok: true, type, title, details, rating: null };
  }

  let rating: number | null = null;
  if (type === 'food') {
    if (!title) return { ok: false, error: 'Tell me the name of the dish.' };
    if (title.length > 100) return { ok: false, error: 'Keep the dish name under 100 letters.' };
    if (body.rating !== undefined && body.rating !== null) {
      if (typeof body.rating !== 'number' || !Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) {
        return { ok: false, error: 'The star rating must be from 1 to 5.' };
      }
      rating = body.rating;
    }
    return { ok: true, type, title, details, rating };
  }

  // feeling
  if (!title) return { ok: false, error: 'Tell me how you feel.' };
  if (title.length > 120) return { ok: false, error: 'Keep the feeling note under 120 letters.' };
  return { ok: true, type, title, details, rating: null };
}

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_KEY_PATTERN = /^entries\/[0-9a-f-]{36}\.(jpg|png|webp|heic)$/;
const ENTRY_COLUMNS = 'id, type, title, details, rating, occurred_at, local_date, week_start, photo_key';
const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1']);

interface PhotoKind {
  contentType: string;
  extension: 'jpg' | 'png' | 'webp' | 'heic';
}

interface Problem {
  ok: false;
  status: 400 | 404 | 413 | 415 | 503;
  error: string;
}

interface EntryPayload {
  ok: true;
  fields: Record<string, unknown>;
  photo: File | null;
}

interface PhotoUpload {
  ok: true;
  photo: File;
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let text = '';
  for (let i = 0; i < length; i += 1) text += String.fromCharCode(bytes[start + i] ?? 0);
  return text;
}

function detectPhotoKind(bytes: Uint8Array): PhotoKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { contentType: 'image/png', extension: 'png' };
  }
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4).toLowerCase();
    if (HEIC_BRANDS.has(brand)) return { contentType: 'image/heic', extension: 'heic' };
  }
  return null;
}

function mediaUrl(key: string | null): string | null {
  return key ? `/media/${key}` : null;
}

async function inspectPhoto(file: File): Promise<{ ok: true; bytes: ArrayBuffer; kind: PhotoKind } | Problem> {
  if (file.size === 0) {
    return { ok: false, status: 400, error: 'That photo file is empty. Please pick another one.' };
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return { ok: false, status: 413, error: 'That photo is larger than 10 MB. Please pick a smaller photo.' };
  }
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PHOTO_BYTES) {
    return { ok: false, status: 413, error: 'That photo is larger than 10 MB. Please pick a smaller photo.' };
  }
  const kind = detectPhotoKind(new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength)));
  if (!kind) {
    return { ok: false, status: 415, error: 'That file type is not supported. Use a JPEG, PNG, WebP or HEIC photo.' };
  }
  return { ok: true, bytes, kind };
}

async function storePhoto(env: Env, file: File): Promise<{ ok: true; key: string } | Problem> {
  if (!env.FILES) {
    return { ok: false, status: 503, error: 'Photo storage is not ready yet. Please try again soon.' };
  }
  const checked = await inspectPhoto(file);
  if (!checked.ok) return checked;
  const key = `entries/${crypto.randomUUID()}.${checked.kind.extension}`;
  await env.FILES.put(key, checked.bytes, { httpMetadata: { contentType: checked.kind.contentType } });
  return { ok: true, key };
}

async function readEntryPayload(c: Context<AppEnv>): Promise<EntryPayload | Problem> {
  const contentType = (c.req.header('content-type') || '').toLowerCase();
  if (contentType.startsWith('multipart/form-data')) {
    let form: FormData;
    try {
      form = await c.req.formData();
    } catch {
      return { ok: false, status: 400, error: 'Could not read that form. Please try again.' };
    }
    const textField = (name: string): string | undefined => {
      const value = form.get(name);
      return typeof value === 'string' ? value : undefined;
    };
    const ratingRaw = textField('rating');
    let rating: unknown = null;
    if (ratingRaw && ratingRaw.trim() !== '') {
      const parsed = Number(ratingRaw);
      rating = Number.isFinite(parsed) ? parsed : ratingRaw;
    }
    const photoValue = form.get('photo');
    const photo = photoValue && typeof photoValue !== 'string' ? photoValue : null;
    return {
      ok: true,
      fields: {
        type: textField('type'),
        title: textField('title'),
        details: textField('details'),
        rating,
      },
      photo,
    };
  }

  const body = await readJson(c);
  if (!body) return { ok: false, status: 400, error: 'Please send the log as JSON or a form.' };
  return { ok: true, fields: body, photo: null };
}

async function readPhotoUpload(c: Context<AppEnv>): Promise<PhotoUpload | Problem> {
  const contentType = (c.req.header('content-type') || '').toLowerCase();
  if (!contentType.startsWith('multipart/form-data')) {
    return { ok: false, status: 400, error: 'Please choose a photo to upload.' };
  }
  try {
    const form = await c.req.formData();
    const value = form.get('photo');
    if (!value || typeof value === 'string') {
      return { ok: false, status: 400, error: 'Please choose a photo to upload.' };
    }
    return { ok: true, photo: value };
  } catch {
    return { ok: false, status: 400, error: 'Could not read that photo. Please try again.' };
  }
}

async function findEntryRow(env: Env, id: string): Promise<EntryRow | null> {
  return env.DB.prepare(`SELECT ${ENTRY_COLUMNS} FROM entries WHERE id = ?`).bind(id).first<EntryRow>();
}

async function findEntry(env: Env, id: string): Promise<Entry | null> {
  const row = await findEntryRow(env, id);
  return row ? mapEntry(row) : null;
}

const app = new Hono<AppEnv>();

app.onError((error, c) => {
  console.error('Request failed', error);
  return c.json({ error: 'Something went wrong. Please try again.' }, 500);
});

app.use('/api/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD' && !isSameOrigin(c)) {
    return c.json({ error: 'This request must come from this app.' }, 403);
  }
  await next();
  c.header('Cache-Control', 'no-store');
});

app.use('/api/*', async (c, next) => {
  try {
    await ensureSchema(c.env);
  } catch (error) {
    console.error('Database setup failed', error);
    return c.json({ error: 'The database is not ready yet. Please try again soon.' }, 503);
  }
  await next();
});

app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'same-origin');
  c.header('X-Frame-Options', 'DENY');
  c.header(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  );
});

app.get('/api/health', (c) => c.json({ ok: true }));

app.get('/api/week', async (c) => {
  const today = localDateKey(new Date());
  const currentWeekStart = weekStartForDateKey(today);
  const startParam = c.req.query('start');
  let weekStart = currentWeekStart;

  if (startParam) {
    if (!isDateKey(startParam)) return c.json({ error: 'That week date is not valid.' }, 400);
    weekStart = weekStartForDateKey(startParam);
  }

  const weekEnd = addDaysKey(weekStart, 6);
  const result = await c.env.DB.prepare(
    `SELECT ${ENTRY_COLUMNS} FROM entries WHERE week_start = ? ORDER BY occurred_at ASC, id ASC`,
  )
    .bind(weekStart)
    .all<EntryRow>();

  const days: DayLog[] = Array.from({ length: 7 }, (_, index) => ({ date: addDaysKey(weekStart, index), entries: [] }));
  const byDate = new Map(days.map((day) => [day.date, day]));
  for (const row of result.results || []) {
    byDate.get(row.local_date)?.entries.push(mapEntry(row));
  }

  const latestRow = await c.env.DB.prepare(
    `SELECT ${ENTRY_COLUMNS} FROM entries ORDER BY occurred_at DESC, id DESC LIMIT 1`,
  ).first<EntryRow>();

  const now = nowParts();
  const response: WeekResponse = {
    weekStart,
    weekEnd,
    today,
    currentWeekStart,
    nowHour: now.hour,
    nowMinute: now.minute,
    days,
    latestEntry: latestRow ? mapEntry(latestRow) : null,
  };
  return c.json(response);
});

app.post('/api/head-rubs', async (c) => {
  const key = await rateLimitKey(c.env, c, 'rub');
  const limit = await takeRateLimit(c.env, key, RUB_MAX_PER_WINDOW, RUB_WINDOW_SECONDS);
  if (!limit.allowed) {
    return c.json({ error: 'Manqi needs a tiny rest. Try again in a moment.' }, 429, {
      'Retry-After': String(limit.retryAfter),
    });
  }
  await c.env.DB.prepare('INSERT INTO head_rubs (created_at) VALUES (?)').bind(new Date().toISOString()).run();

  const apiKey = c.env.RESEND_API_KEY?.trim();
  if (apiKey) {
    try {
      if (await claimHeadRubEmailSlot(c.env, Date.now())) {
        await sendHeadRubEmail(apiKey);
      }
    } catch (error) {
      // Never let an email or cooldown failure reach the visitor. The rub is already saved.
      console.error('Head-rub email skipped', error instanceof Error ? error.name : 'unknown error');
    }
  }

  return c.json({ ok: true }, 201);
});

app.post('/api/admin/login', async (c) => {
  if (!c.env.ADMIN_PASSCODE || !c.env.SESSION_SECRET) {
    return c.json({ error: 'Admin login is not set up yet.' }, 503);
  }
  if (!isSameOrigin(c)) return c.json({ error: 'This request must come from this app.' }, 403);

  const key = await rateLimitKey(c.env, c, 'login');
  const limit = await takeRateLimit(c.env, key, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_SECONDS);
  if (!limit.allowed) {
    return c.json({ error: 'Too many tries. Please wait a few minutes and try again.' }, 429, {
      'Retry-After': String(limit.retryAfter),
    });
  }

  const body = await readJson(c);
  if (!body || typeof body.passcode !== 'string' || body.passcode.length > 300) {
    return c.json({ error: 'Please enter the passcode.' }, 400);
  }

  if (!(await passcodeMatches(c.env, body.passcode))) {
    return c.json({ error: 'That passcode is not right. Try again.' }, 401);
  }

  const token = await createSession(c.env);
  c.header('Set-Cookie', sessionCookie(token, requestIsSecure(c), SESSION_DAYS * 24 * 60 * 60));
  return c.json({ ok: true });
});

app.post('/api/admin/logout', (c) => {
  c.header('Set-Cookie', sessionCookie('', requestIsSecure(c), 0));
  return c.json({ ok: true });
});

app.get('/api/admin/me', async (c) => {
  return c.json({ authenticated: await isAdmin(c), configured: Boolean(c.env.ADMIN_PASSCODE && c.env.SESSION_SECRET) });
});

app.get('/api/admin/email-status', requireAdmin, (c) => {
  return c.json({ configured: Boolean(c.env.RESEND_API_KEY?.trim()) });
});

app.post('/api/entries', requireAdmin, async (c) => {
  const parsed = await readEntryPayload(c);
  if ('error' in parsed) return c.json({ error: parsed.error }, parsed.status);
  const input = validateEntry(parsed.fields);
  if (!input.ok) return c.json({ error: input.error }, 400);

  let photoKey: string | null = null;
  if (parsed.photo) {
    const stored = await storePhoto(c.env, parsed.photo);
    if (!stored.ok) return c.json({ error: stored.error }, stored.status);
    photoKey = stored.key;
  }

  const now = new Date();
  const occurredAt = now.toISOString();
  const localDate = localDateKey(now);
  const weekStart = weekStartForDateKey(localDate);
  const id = crypto.randomUUID();

  try {
    await c.env.DB.prepare(
      'INSERT INTO entries (id, type, title, details, rating, occurred_at, local_date, week_start, created_at, photo_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(id, input.type, input.title, input.details, input.rating, occurredAt, localDate, weekStart, occurredAt, photoKey)
      .run();
  } catch (error) {
    if (photoKey && c.env.FILES) {
      try {
        await c.env.FILES.delete(photoKey);
      } catch {
        // The database error matters more than cleaning up an unused upload.
      }
    }
    throw error;
  }

  const entry: Entry = {
    id,
    type: input.type,
    title: input.title,
    details: input.details,
    rating: input.rating,
    occurredAt,
    localDate,
    weekStart,
    timeLabel: timeLabel(occurredAt),
    photoUrl: mediaUrl(photoKey),
  };
  return c.json({ entry }, 201);
});

app.post('/api/entries/:id/photo', requireAdmin, async (c) => {
  const id = c.req.param('id') ?? '';
  const existing = await findEntryRow(c.env, id);
  if (!existing) return c.json({ error: 'That entry was not found.' }, 404);

  const parsed = await readPhotoUpload(c);
  if ('error' in parsed) return c.json({ error: parsed.error }, parsed.status);
  const stored = await storePhoto(c.env, parsed.photo);
  if (!stored.ok) return c.json({ error: stored.error }, stored.status);

  try {
    await c.env.DB.prepare('UPDATE entries SET photo_key = ? WHERE id = ?').bind(stored.key, id).run();
  } catch (error) {
    if (c.env.FILES) {
      try {
        await c.env.FILES.delete(stored.key);
      } catch {
        // Keep the original database error.
      }
    }
    throw error;
  }

  if (existing.photo_key && c.env.FILES) {
    try {
      await c.env.FILES.delete(existing.photo_key);
    } catch {
      // The new photo is saved even if the old one cannot be removed.
    }
  }

  const entry = await findEntry(c.env, id);
  return c.json({ entry });
});

app.delete('/api/entries/:id/photo', requireAdmin, async (c) => {
  const id = c.req.param('id') ?? '';
  const existing = await findEntryRow(c.env, id);
  if (!existing) return c.json({ error: 'That entry was not found.' }, 404);

  await c.env.DB.prepare('UPDATE entries SET photo_key = NULL WHERE id = ?').bind(id).run();
  if (existing.photo_key && c.env.FILES) {
    try {
      await c.env.FILES.delete(existing.photo_key);
    } catch {
      // The log is still useful without the old photo.
    }
  }
  const entry = await findEntry(c.env, id);
  return c.json({ entry });
});

app.delete('/api/entries/:id', requireAdmin, async (c) => {
  const id = c.req.param('id') ?? '';
  const existing = await findEntryRow(c.env, id);
  if (!existing) return c.json({ error: 'That entry was not found.' }, 404);
  await c.env.DB.prepare('DELETE FROM entries WHERE id = ?').bind(id).run();
  if (existing.photo_key && c.env.FILES) {
    try {
      await c.env.FILES.delete(existing.photo_key);
    } catch {
      // The entry is gone even if its old photo cannot be removed.
    }
  }
  return c.json({ ok: true });
});

app.get('/media/*', async (c) => {
  let key: string;
  try {
    key = decodeURIComponent(new URL(c.req.url).pathname.slice('/media/'.length));
  } catch {
    return c.text('Not found', 404);
  }
  if (!PHOTO_KEY_PATTERN.test(key) || !c.env.FILES) return c.text('Not found', 404);
  const object = await c.env.FILES.get(key);
  if (!object) return c.text('Not found', 404);

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('ETag', object.httpEtag);
  if (c.req.header('if-none-match') === object.httpEtag) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(object.body as unknown as BodyInit, { status: 200, headers });
});

app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
