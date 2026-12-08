/* © Hiệp Hữu Nguyễn */
import express from 'express';
import crypto from 'node:crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { runAutoSolve } from './server/solver.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadFirebaseConfig() {
  let projectId = 'ncs-vscs-asia';
  let firestoreDatabaseId = '(default)';
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8');
    const cfg = JSON.parse(raw);
    if (cfg && typeof cfg.projectId === 'string' && cfg.projectId.trim()) {
      projectId = cfg.projectId.trim();
    }
    if (cfg && typeof cfg.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()) {
      firestoreDatabaseId = cfg.firestoreDatabaseId.trim();
    }
  } catch {
    // Fallback defaults if config file is missing
  }
  return { projectId, firestoreDatabaseId };
}

const { projectId: FIREBASE_PROJECT_ID, firestoreDatabaseId: FIRESTORE_DATABASE_ID } = loadFirebaseConfig();
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

const KNOWN_ALLOWED_ORIGINS = new Set([
  'https://dothipe.github.io',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://localhost:3000',
  'https://127.0.0.1:3000'
]);

const GUEST_RATE_LIMIT = 20;
const AUTH_RATE_LIMIT = 300;
const LICENSE_RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const MAX_RATE_BUCKETS = 10000;
const rateBuckets = new Map();

function sweepRateBuckets(now) {
  for (const [k, v] of rateBuckets.entries()) {
    if (now >= v.resetAt) rateBuckets.delete(k);
  }
  if (rateBuckets.size > MAX_RATE_BUCKETS) {
    const excess = rateBuckets.size - MAX_RATE_BUCKETS;
    let removed = 0;
    for (const k of rateBuckets.keys()) {
      rateBuckets.delete(k);
      if (++removed >= excess) break;
    }
  }
}

setInterval(() => sweepRateBuckets(Date.now()), 5 * 60 * 1000).unref();

function checkRateLimit(key, limit) {
  const now = Date.now();
  let b = rateBuckets.get(key);
  if (!b || now >= b.resetAt) {
    if (rateBuckets.size >= MAX_RATE_BUCKETS) sweepRateBuckets(now);
    b = { count: 0, resetAt: now + RATE_WINDOW_MS };
    rateBuckets.set(key, b);
  }
  if (b.count >= limit) {
    const retrySec = Math.max(1, Math.ceil((b.resetAt - now) / 1000));
    return { allowed: false, retrySec };
  }
  b.count += 1;
  return { allowed: true, retrySec: 0 };
}

function getRequestOwnOrigins(req) {
  const out = new Set();
  const host = String(req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim();
  const protoRaw = String(req.get('x-forwarded-proto') || req.protocol || 'http')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (host) {
    out.add(`${protoRaw === 'https' ? 'https' : 'http'}://${host}`);
    out.add(`https://${host}`);
    out.add(`http://${host}`);
  }
  return out;
}

function isOriginAllowed(originStr, req) {
  if (!originStr || typeof originStr !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(originStr);
  } catch {
    return false;
  }
  const clean = parsed.origin;
  if (KNOWN_ALLOWED_ORIGINS.has(clean)) return true;
  if (getRequestOwnOrigins(req).has(clean)) return true;
  return false;
}

function verifyAutoOrigin(req, res, next) {
  const origin = req.get('origin');
  if (origin) {
    if (!isOriginAllowed(origin, req)) {
      return res.status(403).json({ error: 'Nguồn truy cập không được phép.' });
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') return res.status(204).end();
    return next();
  }
  if (req.method === 'OPTIONS') {
    return res.status(403).json({ error: 'Nguồn truy cập không được phép.' });
  }
  const referer = req.get('referer');
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (isOriginAllowed(refOrigin, req)) return next();
    } catch {
      return res.status(403).json({ error: 'Nguồn truy cập không được phép.' });
    }
    return res.status(403).json({ error: 'Nguồn truy cập không được phép.' });
  }
  if (req.get('sec-fetch-site') === 'same-origin') {
    return next();
  }
  return res.status(403).json({ error: 'Nguồn truy cập không được phép.' });
}

async function verifyFirebaseAuthHeader(authHeader) {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  const token = match[1];
  if (token.length < 20 || token.length > 8192) return null;
  try {
    const { payload } = await jwtVerify(token, GOOGLE_JWKS, {
      issuer: FIREBASE_ISSUER,
      audience: FIREBASE_PROJECT_ID,
      algorithms: ['RS256']
    });
    if (!payload || typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
      return null;
    }
    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      emailVerified: payload.email_verified === true,
      token
    };
  } catch {
    return null;
  }
}

function toIntInRange(val, min, max, defVal = null) {
  if (val === undefined) return defVal;
  if (val === null || val === '') return NaN;
  const num = Number(val);
  if (!Number.isFinite(num)) return NaN;
  const intVal = Math.trunc(num);
  if (intVal !== num || intVal < min || intVal > max) return NaN;
  return intVal;
}

function validateAutoPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Dữ liệu yêu cầu phải là đối tượng JSON hợp lệ.' };
  }
  const mode = body.mode;
  if (mode !== 'block_first' && mode !== 'block_many' && mode !== 'row') {
    return { error: 'Chế độ Auto không hợp lệ.' };
  }
  const dir = body.dir === 'prev' ? 'prev' : 'next';

  if (!Array.isArray(body.sizes) || body.sizes.length < 1 || body.sizes.length > 24) {
    return { error: 'Danh sách size không hợp lệ (tối đa 24 size).' };
  }
  const n = body.sizes.length;
  for (let i = 0; i < n; i++) {
    if (typeof body.sizes[i] !== 'string' || body.sizes[i].length > 40) {
      return { error: 'Tên size không hợp lệ.' };
    }
  }

  if (!Array.isArray(body.rem) || body.rem.length !== n) {
    return { error: 'Số lượng nhu cầu theo size không hợp lệ.' };
  }
  const rem = [];
  let remSum = 0;
  let activeCount = 0;
  for (let i = 0; i < n; i++) {
    const v = toIntInRange(body.rem[i], 0, 1000000);
    if (Number.isNaN(v)) {
      return { error: 'Số lượng theo size phải là số nguyên từ 0 đến 1.000.000.' };
    }
    rem.push(v);
    remSum += v;
    if (v > 0) activeCount++;
  }
  if (activeCount === 0) {
    return { error: 'Không có số lượng dương để tính sơ đồ.' };
  }
  if (remSum > 10000000) {
    return { error: 'Tổng số lượng vượt quá giới hạn cho phép (tối đa 10.000.000).' };
  }

  if (!body.p || typeof body.p !== 'object' || Array.isArray(body.p)) {
    return { error: 'Thông số nguyên liệu không hợp lệ.' };
  }
  const maxR = toIntInRange(body.p.maxR, 1, 100, 5);
  if (Number.isNaN(maxR)) {
    return { error: 'Tỷ lệ lớn nhất (con/sơ đồ) phải là số nguyên từ 1 đến 100.' };
  }
  const maxL = toIntInRange(body.p.maxL, 1, 10000, 100);
  if (Number.isNaN(maxL)) {
    return { error: 'Tối đa lớp/bàn phải là số nguyên từ 1 đến 10.000.' };
  }
  const tolRaw =
    body.p.tol === undefined
      ? 5
      : body.p.tol === null || body.p.tol === ''
      ? NaN
      : Number(body.p.tol);
  if (!Number.isFinite(tolRaw) || tolRaw < 0 || tolRaw > 1000) {
    return { error: 'Dư tối đa (con/size) phải từ 0 đến 1.000.' };
  }
  const p = { maxR, maxL, tol: tolRaw };

  const prevPatterns = [];
  if (body.prevPatterns !== undefined) {
    if (!Array.isArray(body.prevPatterns) || body.prevPatterns.length > 60) {
      return { error: 'Danh sách tỷ lệ đợt trước không hợp lệ.' };
    }
    for (const pt of body.prevPatterns) {
      if (!pt || typeof pt !== 'object' || !Array.isArray(pt.r) || pt.r.length !== n) {
        return { error: 'Tỷ lệ đợt trước không đúng định dạng.' };
      }
      const r = [];
      for (let i = 0; i < n; i++) {
        const v = toIntInRange(pt.r[i], 0, 100);
        if (Number.isNaN(v)) return { error: 'Giá trị tỷ lệ đợt trước không hợp lệ.' };
        r.push(v);
      }
      const len = pt.len != null ? String(pt.len).slice(0, 24) : '';
      prevPatterns.push({ r, len });
    }
  }

  if (body.locked !== undefined) {
    if (!Array.isArray(body.locked) || body.locked.length > 60) {
      return { error: 'Danh sách dòng khóa không hợp lệ.' };
    }
    for (const lk of body.locked) {
      if (!lk || typeof lk !== 'object' || !Array.isArray(lk.r) || lk.r.length !== n) {
        return { error: 'Dữ liệu dòng khóa không hợp lệ.' };
      }
      for (let i = 0; i < n; i++) {
        const v = toIntInRange(lk.r[i], 0, 100);
        if (Number.isNaN(v)) return { error: 'Tỷ lệ ở dòng khóa không hợp lệ.' };
      }
    }
  }

  let firstAlt = null;
  if (mode === 'block_many') {
    const fa = body.firstAlt;
    if (!fa || typeof fa !== 'object' || !Array.isArray(fa.m) || fa.m.length < 1 || fa.m.length > 80) {
      return { error: 'Thiếu phương án gốc hợp lệ để tìm thêm phương án.' };
    }
    const cleanM = [];
    for (const row of fa.m) {
      if (!row || typeof row !== 'object' || !Array.isArray(row.r) || row.r.length !== n) {
        return { error: 'Dữ liệu sơ đồ gốc không hợp lệ.' };
      }
      const r = [];
      for (let i = 0; i < n; i++) {
        const v = toIntInRange(row.r[i], 0, 100);
        if (Number.isNaN(v)) return { error: 'Tỷ lệ sơ đồ gốc không hợp lệ.' };
        r.push(v);
      }
      const L = toIntInRange(row.L, 1, 1000000);
      if (Number.isNaN(L)) return { error: 'Số lớp sơ đồ gốc không hợp lệ.' };
      cleanM.push({
        r,
        L,
        len: row.len != null ? String(row.len).slice(0, 24) : '',
        ru: !!row.ru
      });
    }
    firstAlt = {
      m: cleanM,
      nw: typeof fa.nw === 'number' && Number.isFinite(fa.nw) ? Math.max(0, Math.trunc(fa.nw)) : undefined,
      sm: !!fa.sm,
      tag: typeof fa.tag === 'string' ? fa.tag.slice(0, 120) : ''
    };
  }

  const rowIndex = toIntInRange(body.rowIndex, 0, 200, 0);
  if (Number.isNaN(rowIndex)) {
    return { error: 'Chỉ số dòng sơ đồ không hợp lệ.' };
  }
  const firstNote = typeof body.firstNote === 'string' ? body.firstNote.slice(0, 400) : '';

  return {
    value: { mode, rem, p, dir, prevPatterns, firstAlt, firstNote, rowIndex }
  };
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;

app.use((req, res, next) => {
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.run.app"
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.options('/api/auto', verifyAutoOrigin);
app.post('/api/auto', verifyAutoOrigin, express.json({ limit: '200kb' }), async (req, res) => {
  const authInfo = await verifyFirebaseAuthHeader(req.get('authorization'));
  if (authInfo) {
    const rl = checkRateLimit('uid:' + authInfo.uid, AUTH_RATE_LIMIT);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retrySec));
      return res.status(429).json({
        error: `Bạn đã vượt quá giới hạn ${AUTH_RATE_LIMIT} lượt Auto mỗi giờ. Vui lòng thử lại sau ít phút.`,
        code: 'RATE_LIMIT'
      });
    }
  } else {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const rl = checkRateLimit('ip:' + clientIp, GUEST_RATE_LIMIT);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retrySec));
      return res.status(429).json({
        error: `Chế độ khách chỉ cho phép tối đa ${GUEST_RATE_LIMIT} lượt Auto mỗi giờ. Vui lòng đăng nhập Google hoặc thử lại sau.`,
        code: 'RATE_LIMIT'
      });
    }
  }

  const checked = validateAutoPayload(req.body);
  if (checked.error) {
    return res.status(400).json({ error: checked.error, code: 'BAD_INPUT' });
  }

  try {
    const result = runAutoSolve(checked.value);
    return res.json(result);
  } catch {
    return res.status(500).json({ error: 'Lỗi máy chủ khi tính toán sơ đồ. Vui lòng thử lại.' });
  }
});

function getLicensePrivateKey() {
  const raw = process.env.LICENSE_PRIVATE_KEY;
  if (!raw || typeof raw !== 'string') return '';
  let s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n');
  const m = s.match(/-----BEGIN PRIVATE KEY-----([\s\S]*?)-----END PRIVATE KEY-----/);
  if (!m) return '';
  const b64 = m[1].replace(/\s+/g, '');
  if (!b64) return '';
  const lines = b64.match(/.{1,64}/g);
  if (!lines || !lines.length) return '';
  return `-----BEGIN PRIVATE KEY-----\n${lines.join('\n')}\n-----END PRIVATE KEY-----\n`;
}

app.post('/api/license', async (req, res) => {
  const authInfo = await verifyFirebaseAuthHeader(req.get('authorization'));
  if (!authInfo) {
    return res.status(401).json({ error: 'Thiếu hoặc sai mã xác thực đăng nhập.' });
  }
  if (!authInfo.emailVerified) {
    return res.status(403).json({ error: 'Tài khoản chưa xác minh email.' });
  }

  const rl = checkRateLimit('lic:' + authInfo.uid, LICENSE_RATE_LIMIT);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retrySec));
    return res.status(429).json({
      error: `Bạn đã vượt quá giới hạn ${LICENSE_RATE_LIMIT} lượt cấp giấy phép mỗi giờ. Vui lòng thử lại sau ít phút.`,
      code: 'RATE_LIMIT'
    });
  }

  const privatePem = getLicensePrivateKey();
  if (!privatePem) {
    return res.status(503).json({ error: 'Chưa cấu hình giấy phép.' });
  }

  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/users/${encodeURIComponent(authInfo.uid)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  let fields = null;
  try {
    const fsRes = await fetch(docUrl, {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + authInfo.token },
      signal: ctrl.signal
    });
    if (!fsRes.ok) {
      return res.status(404).json({ error: 'Không tìm thấy hồ sơ người dùng.' });
    }
    const doc = await fsRes.json();
    fields = doc && doc.fields && typeof doc.fields === 'object' ? doc.fields : null;
  } catch {
    return res.status(404).json({ error: 'Không thể đọc hồ sơ người dùng.' });
  } finally {
    clearTimeout(timer);
  }

  if (!fields) {
    return res.status(404).json({ error: 'Không tìm thấy dữ liệu hồ sơ người dùng.' });
  }

  const plan = fields.plan && typeof fields.plan.stringValue === 'string' ? fields.plan.stringValue : '';
  if (plan !== 'trial' && plan !== 'paid' && plan !== 'locked') {
    return res.status(404).json({ error: 'Trạng thái gói trong hồ sơ không hợp lệ.' });
  }

  let paidUntil = null;
  if (fields.paidUntil && typeof fields.paidUntil.timestampValue === 'string') {
    const ms = Date.parse(fields.paidUntil.timestampValue);
    if (Number.isFinite(ms)) paidUntil = ms;
  }

  const now = Date.now();
  const payload = {
    v: 1,
    uid: authInfo.uid,
    email: authInfo.email,
    plan,
    paidUntil,
    iat: now,
    exp: now + 35 * 24 * 3600 * 1000
  };

  try {
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.sign('sha256', Buffer.from(body, 'utf8'), {
      key: privatePem,
      dsaEncoding: 'ieee-p1363'
    });
    const token = `${body}.${sig.toString('base64url')}`;
    return res.status(200).json({ token });
  } catch (err) {
    const detail = err && (err.code || err.message) ? String(err.code || err.message) : 'unknown';
    console.error('[license sign error]', detail);
    return res.status(500).json({ error: 'Không thể ký giấy phép.' });
  }
});

app.use('/api', (err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Dữ liệu gửi lên vượt quá giới hạn 200 KB.' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Dữ liệu JSON không hợp lệ.' });
  }
  return res.status(500).json({ error: 'Lỗi xử lý yêu cầu tính toán.' });
});

app.use('/images', express.static(path.join(__dirname, 'images')));
app.use('/src', express.static(path.join(__dirname, 'src')));
app.use('/dist', express.static(path.join(__dirname, 'dist')));

app.get('/favicon.ico', (req, res) => {
  res.sendFile(path.join(__dirname, 'favicon.ico'));
});

app.get('/firebase-applet-config.json', (req, res) => {
  res.sendFile(path.join(__dirname, 'firebase-applet-config.json'));
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/index.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.includes('.')) {
    return res.sendFile(path.join(__dirname, 'index.html'));
  }
  next();
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});
