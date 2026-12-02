// Backend form kontak untuk VPS (Nginx -> Node.js).
// Menerima POST /api/kontak, menyimpan pesan ke data/pesan.jsonl,
// lalu (jika SMTP diatur) meneruskannya ke email Anda.
import http from 'node:http';
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;

const config = {
  host: env.HOST || '127.0.0.1',
  port: Number(env.PORT || 3001),
  trustProxy: env.TRUST_PROXY === '1',
  allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  dataFile: path.resolve(__dirname, env.DATA_FILE || 'data/pesan.jsonl'),
  rateLimit: Number(env.RATE_LIMIT || 5), // maksimal kiriman per IP
  rateWindowMs: Number(env.RATE_WINDOW_MIN || 15) * 60 * 1000,
  mailTo: env.MAIL_TO || '',
  mailFrom: env.MAIL_FROM || '',
};

const mailer = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT || 587),
      secure: env.SMTP_SECURE === '1', // true untuk port 465
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null;

const MAX_BODY = 10 * 1024; // 10 KB cukup untuk satu pesan
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ---------- rate limit sederhana di memori ----------
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < config.rateWindowMs);
  list.push(now);
  hits.set(ip, list);
  return list.length > config.rateLimit;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) {
    if (list.every((t) => now - t >= config.rateWindowMs)) hits.delete(ip);
  }
}, 60 * 1000).unref();

// ---------- helper ----------
function clientIp(req) {
  if (config.trustProxy) {
    const real = req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0];
    if (real) return String(real).trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function corsHeaders(req) {
  const origin = req.headers.origin;
  if (origin && config.allowedOrigins.includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
      Vary: 'Origin',
    };
  }
  return {};
}

function send(res, status, data, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...extra });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        tooLarge = true; // terus baca sampai habis (dibuang) supaya klien tetap dapat balasan 413
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (tooLarge) reject(Object.assign(new Error('too large'), { status: 413 }));
      else resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

function parseBody(raw, type = '') {
  if (type.includes('application/json')) return JSON.parse(raw || '{}');
  return Object.fromEntries(new URLSearchParams(raw));
}

function validate(f) {
  const nama = String(f.nama || '').trim();
  const email = String(f.email || '').trim();
  const pesan = String(f.pesan || '').trim();
  if (!nama || nama.length > 100) return { error: 'Nama wajib diisi (maks. 100 karakter).' };
  if (!EMAIL_RE.test(email) || email.length > 150) return { error: 'Alamat email tidak valid.' };
  if (pesan.length < 10 || pesan.length > 3000) return { error: 'Pesan harus 10–3000 karakter.' };
  return { data: { nama, email, pesan } };
}

async function save(entry) {
  await mkdir(path.dirname(config.dataFile), { recursive: true });
  await appendFile(config.dataFile, JSON.stringify(entry) + '\n', 'utf8');
}

async function notify({ nama, email, pesan, ip, waktu }) {
  if (!mailer || !config.mailTo) return false;
  const safeName = nama.replace(/[\r\n]+/g, ' ').slice(0, 100);
  await mailer.sendMail({
    from: config.mailFrom || config.mailTo,
    to: config.mailTo,
    replyTo: { name: safeName, address: email },
    subject: `Pesan baru dari website: ${safeName}`,
    text: `Nama  : ${nama}\nEmail : ${email}\nWaktu : ${waktu}\nIP    : ${ip}\n\n${pesan}\n`,
  });
  return true;
}

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const cors = corsHeaders(req);

  if (url.pathname === '/api/kontak/health' && req.method === 'GET') {
    return send(res, 200, { ok: true, smtp: Boolean(mailer && config.mailTo) });
  }
  if (url.pathname !== '/api/kontak') return send(res, 404, { ok: false, error: 'Tidak ditemukan.' });
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    return res.end();
  }
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Metode tidak diizinkan.' }, { Allow: 'POST', ...cors });

  const ip = clientIp(req);
  try {
    const fields = parseBody(await readBody(req), req.headers['content-type']);

    // Honeypot: bot biasanya mengisi semua kolom. Balas "sukses" tanpa menyimpan.
    if (fields['bot-field']) return send(res, 200, { ok: true }, cors);

    if (rateLimited(ip)) {
      return send(res, 429, { ok: false, error: 'Terlalu banyak pesan. Coba lagi beberapa menit lagi.' }, cors);
    }

    const { error, data } = validate(fields);
    if (error) return send(res, 400, { ok: false, error }, cors);

    const entry = { ...data, ip, waktu: new Date().toISOString(), ua: String(req.headers['user-agent'] || '').slice(0, 200) };
    await save(entry); // simpan dulu, supaya pesan tidak hilang kalau email gagal

    try {
      await notify(entry);
    } catch (err) {
      console.error('[kontak] gagal kirim email:', err.message);
    }

    console.log(`[kontak] pesan baru dari ${data.email} (${ip})`);
    return send(res, 200, { ok: true }, cors);
  } catch (err) {
    if (err.status === 413) return send(res, 413, { ok: false, error: 'Pesan terlalu panjang.' }, cors);
    if (err instanceof SyntaxError) return send(res, 400, { ok: false, error: 'Format data tidak valid.' }, cors);
    console.error('[kontak] error:', err);
    return send(res, 500, { ok: false, error: 'Terjadi kesalahan di server.' }, cors);
  }
});

server.listen(config.port, config.host, () => {
  console.log(`[kontak] berjalan di http://${config.host}:${config.port}/api/kontak`);
  if (!mailer || !config.mailTo) console.log('[kontak] SMTP belum diatur: pesan hanya disimpan ke', config.dataFile);
});
