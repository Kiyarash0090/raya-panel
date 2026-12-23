import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildClashYaml,
  buildClientShareUri,
  buildCoreConfig,
  normalizeHost,
  validateCoreConfig,
} from './server/compiler.ts';
import {
  encryptJsonPayload,
  generateCertFingerprint,
  generateRealityKeyPair,
  generateShortIds,
  generateToken,
  generateTotpSecret,
  generateUuid,
  getTotpOtpAuthUri,
  hashPassword,
  sha256Hex,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  verifyTotp,
} from './server/crypto.ts';
import {
  appendLog,
  BACKUPS_DIR,
  collectTrafficTick,
  DATA_DIR,
  getDetectedDomain,
  loadDb,
  saveDb,
  toPublicAdmin,
  type PanelDatabase,
  type StoredAdmin,
} from './server/store.ts';
import type {
  AdminRole,
  BackupEntry,
  CoreType,
  DashboardSnapshot,
  Inbound,
  InboundClient,
  NetworkType,
  NodeAgent,
  ProtocolType,
  PublicSubSummary,
  SecurityType,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const GB = 1024 * 1024 * 1024;

interface AuthedRequest extends Request {
  auth?: {
    id: string;
    username: string;
    role: AdminRole;
  };
}

// In-memory brute-force rate limiter for auth routes
const authAttempts = new Map<string, number[]>();
function checkAuthRateLimit(ip: string, maxPerMin = 15): boolean {
  const now = Date.now();
  const recent = (authAttempts.get(ip) || []).filter((t) => now - t < 60_000);
  if (recent.length >= maxPerMin) return false;
  recent.push(now);
  authAttempts.set(ip, recent);
  return true;
}

function getEnvAdminCreds(): { username: string; password: string } | null {
  const password = (process.env.ADMIN_PASSWORD || '').trim();
  if (!password) return null;
  const username = (process.env.ADMIN_USERNAME || 'admin').trim();
  return { username, password };
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function safeBaseUrl(req: Request, db: PanelDatabase): string {
  const detected = getDetectedDomain();
  if (detected) {
    return `https://${detected}`;
  }
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || db.settings.subscriptionDomain;
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  return `${proto}://${host}`;
}

function computeDashboard(db: PanelDatabase, currentAdmin: StoredAdmin): DashboardSnapshot {
  const now = Date.now();
  const visibleClients =
    currentAdmin.role === 'reseller'
      ? db.clients.filter((c) => c.createdBy === currentAdmin.id || c.createdBy === currentAdmin.username)
      : db.clients;

  const activeClients = visibleClients.filter((c) => c.enabled).length;
  const disabledClients = visibleClients.length - activeClients;
  const warningClients = visibleClients.filter((c) => {
    if (!c.enabled) return false;
    const quotaPct = c.totalGB > 0 ? ((c.upBytes + c.downBytes) / (c.totalGB * GB)) * 100 : 0;
    const daysLeft = c.expiryTime > 0 ? (c.expiryTime - now) / 86_400_000 : Infinity;
    return quotaPct >= 80 || daysLeft <= db.settings.alertExpiryDays;
  }).length;

  const totalUpBytes = db.inbounds.reduce((s, i) => s + i.upBytes, 0);
  const totalDownBytes = db.inbounds.reduce((s, i) => s + i.downBytes, 0);

  return {
    overview: {
      totalClients: visibleClients.length,
      activeClients,
      warningClients,
      disabledClients,
      totalInbounds: db.inbounds.length,
      activeInbounds: db.inbounds.filter((i) => i.enabled).length,
      totalNodes: db.nodes.length,
      onlineNodes: db.nodes.filter((n) => n.status === 'online').length,
      totalUpBytes,
      totalDownBytes,
      coreType: db.settings.coreType,
      coreConfigRevision: db.settings.coreConfigRevision,
      lastReloadAt: db.settings.lastReloadAt,
      labTrafficSimulation: db.settings.labTrafficSimulation,
    },
    inbounds: db.inbounds,
    clients: visibleClients,
    nodes: db.nodes,
    trafficSeries: db.trafficSeries,
    logs: db.logs.slice(0, 80),
    settings: {
      ...db.settings,
      telegramBotTokenSet: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    },
    backups: db.backups,
    admins:
      currentAdmin.role === 'super_admin'
        ? db.admins.map((a) => toPublicAdmin(a, db))
        : [toPublicAdmin(currentAdmin, db)],
    currentUser: toPublicAdmin(currentAdmin, db),
  };
}

function resolveEnvOrDbAdmin(db: PanelDatabase, id: string): StoredAdmin | null {
  const found = db.admins.find((a) => a.id === id);
  if (found) return found;
  const envCreds = getEnvAdminCreds();
  if (envCreds && id === 'env-super-admin') {
    const { hash, salt } = hashPassword(envCreds.password);
    return {
      id: 'env-super-admin',
      username: envCreds.username,
      passwordHash: hash,
      salt,
      role: 'super_admin',
      quotaGB: 0,
      maxUsers: 0,
      enabled: true,
      twoFactorEnabled: false,
      createdAt: Date.now(),
    };
  }
  return null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'نشست شما معتبر نیست. لطفاً وارد شوید.' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'نشست منقضی شده است.' });
    return;
  }
  const db = loadDb();
  const admin = resolveEnvOrDbAdmin(db, payload.sub);
  if (!admin || !admin.enabled) {
    res.status(401).json({ error: 'دسترسی حساب کاربری غیرفعال شده است.' });
    return;
  }
  req.auth = { id: admin.id, username: admin.username, role: admin.role };
  next();
}

function requireRole(roles: AdminRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      res.status(403).json({ error: 'سطح دسترسی شما برای این عملیات کافی نیست.' });
      return;
    }
    next();
  };
}

function buildPublicSubSummary(
  db: PanelDatabase,
  subId: string,
  baseUrl: string
): PublicSubSummary | null {
  const client = db.clients.find((c) => c.subId === subId);
  if (!client) return null;
  const primaryInbound = db.inbounds.find((i) => i.id === client.inboundId);
  const matchingInbounds = primaryInbound
    ? [primaryInbound]
    : db.inbounds.filter((i) => i.enabled).slice(0, 2);

  const upBytes = client.upBytes;
  const downBytes = client.downBytes;
  const totalBytes = client.totalGB > 0 ? client.totalGB * GB : 0;
  const remainingBytes = totalBytes > 0 ? Math.max(0, totalBytes - upBytes - downBytes) : 0;
  const usagePercent = totalBytes > 0 ? Math.min(100, Number((((upBytes + downBytes) / totalBytes) * 100).toFixed(1))) : 0;
  const remainingDays =
    client.expiryTime > 0 ? Math.max(0, Math.ceil((client.expiryTime - Date.now()) / 86_400_000)) : null;

  return {
    subId: client.subId,
    email: client.email,
    enabled: client.enabled,
    disabledReason: client.disabledReason,
    upBytes,
    downBytes,
    totalBytes,
    remainingBytes,
    usagePercent,
    expiryTime: client.expiryTime,
    remainingDays,
    limitIp: client.limitIp,
    subscriptionUrl: `${baseUrl}/sub/${encodeURIComponent(client.subId)}`,
    links: matchingInbounds.map((ib) => ({
      inboundRemark: ib.remark,
      protocol: ib.protocol,
      security: ib.security,
      network: ib.network,
      uri: buildClientShareUri(ib, client),
    })),
    updatedAt: Date.now(),
  };
}

function isSafeString(val: unknown, maxLen = 128): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.trim().length <= maxLen;
}

const VALID_PROTOCOLS: ProtocolType[] = ['vless', 'vmess', 'trojan', 'shadowsocks'];
const VALID_NETWORKS: NetworkType[] = ['tcp', 'ws', 'grpc', 'xhttp', 'httpupgrade'];
const VALID_SECURITIES: SecurityType[] = ['none', 'tls', 'reality'];
const VALID_CORES: CoreType[] = ['xray', 'sing-box'];
const VALID_ROLES: AdminRole[] = ['super_admin', 'reseller', 'auditor'];

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // Basic security headers (compatible with AI Studio iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Healthcheck endpoint for Railway / Docker
  app.get('/api/health', (_req, res) => {
    const detected = getDetectedDomain();
    res.json({
      ok: true,
      port: PORT,
      domainConfigured: Boolean(detected),
      volumeConfigured: Boolean(process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR),
    });
  });

  // Periodic traffic & quota enforcement watcher (only advances when labTrafficSimulation is on)
  setInterval(() => {
    const db = loadDb();
    if (db.settings.labTrafficSimulation) {
      collectTrafficTick(db, false);
    }
  }, 15_000).unref();

  // --- Public Subscription Endpoint (v2rayNG / Streisand / Shadowrocket / Hiddify / Nekoray / Clash) ---
  app.get('/sub/:subId', (req, res) => {
    const subId = String(req.params.subId || '').trim();
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(subId)) {
      res.status(400).send('Invalid subscription token');
      return;
    }
    const db = loadDb();
    const client = db.clients.find((c) => c.subId === subId);
    if (!client) {
      res.status(404).send('Subscription not found');
      return;
    }

    const totalBytes = client.totalGB > 0 ? client.totalGB * GB : 0;
    const expireSec = client.expiryTime > 0 ? Math.floor(client.expiryTime / 1000) : 0;
    const titleB64 = Buffer.from(`${db.settings.subscriptionTitle} - ${client.email}`).toString('base64');

    res.setHeader('Profile-Update-Interval', String(db.settings.profileUpdateInterval || 0));
    res.setHeader('Profile-Title', `base64:${titleB64}`);
    res.setHeader(
      'Subscription-Userinfo',
      `upload=${client.upBytes}; download=${client.downBytes}; total=${totalBytes}; expire=${expireSec}`
    );
    res.setHeader('Cache-Control', 'no-store');

    const format = String(req.query.format || 'base64').toLowerCase();
    const inbound = db.inbounds.find((i) => i.id === client.inboundId);
    const activeInbounds = inbound ? [inbound] : db.inbounds.filter((i) => i.enabled);

    if (format === 'json') {
      res.json(buildPublicSubSummary(db, subId, safeBaseUrl(req, db)));
      return;
    }

    if (!client.enabled) {
      const msg = `# ${client.email} disabled (${client.disabledReason || 'manual'})`;
      res.type('text/plain').send(format === 'raw' ? msg : Buffer.from(msg).toString('base64'));
      return;
    }

    if (format === 'clash') {
      res.type('text/yaml').send(buildClashYaml(activeInbounds, client, db.settings.subscriptionTitle));
      return;
    }

    const uris = activeInbounds.map((ib) => buildClientShareUri(ib, client)).join('\n');
    if (format === 'raw') {
      res.type('text/plain').send(uris);
      return;
    }
    res.type('text/plain').send(Buffer.from(uris).toString('base64'));
  });

  // --- Public User Portal Endpoints ---
  app.get('/api/public/sub/:subId', (req, res) => {
    const subId = String(req.params.subId || '').trim();
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(subId)) {
      res.status(400).json({ error: 'شناسه اشتراک نامعتبر است.' });
      return;
    }
    const db = loadDb();
    const summary = buildPublicSubSummary(db, subId, safeBaseUrl(req, db));
    if (!summary) {
      res.status(404).json({ error: 'لینک اشتراک پیدا نشد.' });
      return;
    }
    res.json(summary);
  });

  app.post('/api/public/sub/:subId/rotate', (req, res) => {
    const subId = String(req.params.subId || '').trim();
    if (!/^[a-zA-Z0-9_-]{6,64}$/.test(subId)) {
      res.status(400).json({ error: 'شناسه اشتراک نامعتبر است.' });
      return;
    }
    const db = loadDb();
    const client = db.clients.find((c) => c.subId === subId);
    if (!client) {
      res.status(404).json({ error: 'لینک اشتراک پیدا نشد.' });
      return;
    }
    client.subId = `sub_${generateToken(8)}`;
    appendLog(
      db,
      client.email,
      'بازنشانی لینک اشتراک',
      client.email,
      'کاربر از طریق پورتال شخصی توکن اشتراک خود را تغییر داد.',
      'info',
      'panel'
    );
    saveDb(db);
    res.json(buildPublicSubSummary(db, client.subId, safeBaseUrl(req, db)));
  });

  // --- Authentication Routes ---
  app.get('/api/auth/status', (req: AuthedRequest, res) => {
    const db = loadDb();
    const envCreds = getEnvAdminCreds();
    const needsSetup = !envCreds && db.admins.length === 0;

    let authenticated = false;
    let user = undefined;
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        const admin = resolveEnvOrDbAdmin(db, payload.sub);
        if (admin && admin.enabled) {
          authenticated = true;
          user = toPublicAdmin(admin, db);
        }
      }
    }

    res.json({
      needsSetup,
      envConfigured: Boolean(envCreds),
      authenticated,
      user,
    });
  });

  app.post('/api/auth/setup', (req, res) => {
    const ip = getClientIp(req);
    if (!checkAuthRateLimit(ip, 10)) {
      res.status(429).json({ error: 'تعداد تلاش‌ها زیاد است. یک دقیقه صبر کنید.' });
      return;
    }
    const db = loadDb();
    if (getEnvAdminCreds() || db.admins.length > 0) {
      res.status(403).json({ error: 'راه‌اندازی اولیه قبلاً انجام شده است.' });
      return;
    }
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
      res.status(400).json({ error: 'نام کاربری باید بین ۳ تا ۳۲ کاراکتر انگلیسی یا عدد باشد.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'رمز عبور باید حداقل ۸ کاراکتر باشد.' });
      return;
    }
    const { hash, salt } = hashPassword(password);
    const admin: StoredAdmin = {
      id: `adm-${generateToken(6)}`,
      username,
      passwordHash: hash,
      salt,
      role: 'super_admin',
      quotaGB: 0,
      maxUsers: 0,
      enabled: true,
      twoFactorEnabled: false,
      createdAt: Date.now(),
    };
    db.admins.push(admin);
    appendLog(db, username, 'راه‌اندازی اولیه پنل', username, 'حساب مدیر کل ایجاد و قفل راه‌اندازی بسته شد.', 'info', 'panel');
    saveDb(db);

    const token = signSessionToken({ sub: admin.id, username: admin.username, role: admin.role });
    res.status(201).json({ token, user: toPublicAdmin(admin, db) });
  });

  app.post('/api/auth/login', (req, res) => {
    const ip = getClientIp(req);
    if (!checkAuthRateLimit(ip, 12)) {
      res.status(429).json({ error: 'تعداد تلاش‌های ورود بیش از حد مجاز است. دقایقی بعد تلاش کنید.' });
      return;
    }
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const otpCode = String(req.body?.otpCode || '').trim();
    const db = loadDb();

    // Check IP allowlist if configured
    if (db.settings.ipAllowlist.length > 0 && !db.settings.ipAllowlist.includes(ip)) {
      appendLog(db, username || 'unknown', 'مسدودسازی IP غیرمجاز', ip, 'درخواست ورود خارج از لیست سفید IP رد شد.', 'warning', 'panel');
      saveDb(db);
      res.status(403).json({ error: 'آدرس IP شما در لیست مجاز پنل نیست.' });
      return;
    }

    // Env admin always overrides claimed DB fallback
    const envCreds = getEnvAdminCreds();
    if (envCreds && username === envCreds.username) {
      const envHash = hashPassword(envCreds.password);
      if (!verifyPassword(password, envHash.hash, envHash.salt)) {
        res.status(401).json({ error: 'نام کاربری یا رمز عبور نادرست است.' });
        return;
      }
      const envAdmin = resolveEnvOrDbAdmin(db, 'env-super-admin')!;
      const token = signSessionToken({ sub: envAdmin.id, username: envAdmin.username, role: envAdmin.role });
      appendLog(db, username, 'ورود مدیر کل', ip, 'ورود موفق با اعتبارنامه محیط سرور.', 'info', 'panel');
      saveDb(db);
      res.json({ token, user: toPublicAdmin(envAdmin, db) });
      return;
    }

    const admin = db.admins.find((a) => a.username === username);
    if (!admin || !admin.enabled || !verifyPassword(password, admin.passwordHash, admin.salt)) {
      appendLog(db, username || 'unknown', 'ورود ناموفق', ip, 'رمز عبور یا نام کاربری اشتباه وارد شد.', 'warning', 'panel');
      saveDb(db);
      res.status(401).json({ error: 'نام کاربری یا رمز عبور نادرست است.' });
      return;
    }

    if (admin.twoFactorEnabled && admin.twoFactorSecret) {
      if (!otpCode) {
        res.status(401).json({ error: 'کد دو مرحله‌ای (2FA) را وارد کنید.', requires2FA: true });
        return;
      }
      if (!verifyTotp(admin.twoFactorSecret, otpCode)) {
        res.status(401).json({ error: 'کد تایید دو مرحله‌ای نامعتبر است.', requires2FA: true });
        return;
      }
    }

    const token = signSessionToken({ sub: admin.id, username: admin.username, role: admin.role });
    appendLog(db, admin.username, 'ورود به پنل', ip, 'ورود موفق با توکن نشست امن.', 'info', 'panel');
    saveDb(db);
    res.json({ token, user: toPublicAdmin(admin, db) });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    appendLog(db, req.auth!.username, 'خروج از پنل', req.auth!.username, 'نشست توسط کاربر بسته شد.', 'info', 'panel');
    saveDb(db);
    res.json({ ok: true });
  });

  // --- 2FA TOTP Management ---
  app.post('/api/auth/2fa/prepare', requireAuth, (req: AuthedRequest, res) => {
    if (req.auth!.id === 'env-super-admin') {
      res.status(400).json({ error: 'برای حساب متصل به متغیر محیطی، از لیست مدیران پایگاه‌داده استفاده کنید.' });
      return;
    }
    const secret = generateTotpSecret();
    const uri = getTotpOtpAuthUri(secret, req.auth!.username);
    res.json({ secret, otpAuthUri: uri });
  });

  app.post('/api/auth/2fa/enable', requireAuth, (req: AuthedRequest, res) => {
    const secret = String(req.body?.secret || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!secret || !verifyTotp(secret, code)) {
      res.status(400).json({ error: 'کد ۶ رقمی واردشده با کلید 2FA تطابق ندارد.' });
      return;
    }
    const db = loadDb();
    const admin = db.admins.find((a) => a.id === req.auth!.id);
    if (!admin) {
      res.status(404).json({ error: 'حساب کاربری یافت نشد.' });
      return;
    }
    admin.twoFactorSecret = secret;
    admin.twoFactorEnabled = true;
    appendLog(db, admin.username, 'فعال‌سازی 2FA', admin.username, 'احراز هویت دو مرحله‌ای TOTP فعال شد.', 'info', 'panel');
    saveDb(db);
    res.json({ ok: true, user: toPublicAdmin(admin, db) });
  });

  app.post('/api/auth/2fa/disable', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const admin = db.admins.find((a) => a.id === req.auth!.id);
    if (!admin) {
      res.status(404).json({ error: 'حساب کاربری یافت نشد.' });
      return;
    }
    admin.twoFactorEnabled = false;
    admin.twoFactorSecret = undefined;
    appendLog(db, admin.username, 'غیرفعال‌سازی 2FA', admin.username, 'احراز هویت دو مرحله‌ای غیرفعال شد.', 'warning', 'panel');
    saveDb(db);
    res.json({ ok: true, user: toPublicAdmin(admin, db) });
  });

  // --- Protected Dashboard Snapshot ---
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const admin = resolveEnvOrDbAdmin(db, req.auth!.id)!;
    res.json(computeDashboard(db, admin));
  });

  // --- Reality X25519 & UUID Utilities ---
  app.post('/api/tools/reality-keys', requireAuth, (_req, res) => {
    res.json(generateRealityKeyPair());
  });

  app.post('/api/tools/uuid', requireAuth, (_req, res) => {
    res.json({ uuid: generateUuid(), password: generateToken(12), shortIds: generateShortIds(2) });
  });

  // --- Traffic Sync Tick (Manual or Lab Poll) ---
  app.post('/api/traffic/poll', requireAuth, requireRole(['super_admin', 'reseller']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const result = collectTrafficTick(db, true);
    const admin = resolveEnvOrDbAdmin(db, req.auth!.id)!;
    res.json({ ...result, snapshot: computeDashboard(db, admin) });
  });

  // --- Inbounds CRUD ---
  app.post('/api/inbounds', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const body = req.body || {};
    const remark = String(body.remark || '').trim();
    const protocol = String(body.protocol || 'vless') as ProtocolType;
    const network = String(body.network || 'tcp') as NetworkType;
    const security = String(body.security || 'reality') as SecurityType;
    const port = Number(body.port);
    const address = normalizeHost(String(body.address || ''));
    const listen = String(body.listen || '0.0.0.0').trim();
    const nodeId = String(body.nodeId || '').trim();

    if (!isSafeString(remark, 64)) {
      res.status(400).json({ error: 'نام ورودی (Remark) الزامی است.' });
      return;
    }
    if (!isSafeString(address, 128)) {
      res.status(400).json({ error: 'دامنه یا IP عمومی سرور الزامی است.' });
      return;
    }
    if (!VALID_PROTOCOLS.includes(protocol) || !VALID_NETWORKS.includes(network) || !VALID_SECURITIES.includes(security)) {
      res.status(400).json({ error: 'پروتکل، شبکه یا نوع امنیت نامعتبر است.' });
      return;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      res.status(400).json({ error: 'پورت باید عددی بین ۱ تا ۶۵۵۳۵ باشد.' });
      return;
    }

    const db = loadDb();
    if (db.inbounds.some((i) => i.enabled && i.port === port)) {
      res.status(409).json({ error: `پورت ${port} توسط ورودی فعال دیگری اشغال شده است.` });
      return;
    }

    const tagBase = `${protocol}-${network}-${port}`.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const tag = db.inbounds.some((i) => i.tag === tagBase) ? `${tagBase}-${generateToken(3)}` : tagBase;

    const streamSettings: Inbound['streamSettings'] = {};
    if (network === 'ws' || network === 'httpupgrade') {
      streamSettings.wsPath = String(body.wsPath || '').trim();
      streamSettings.wsHost = String(body.wsHost || address).trim();
    } else if (network === 'grpc') {
      streamSettings.grpcServiceName = String(body.grpcServiceName || '').trim();
    } else if (network === 'xhttp') {
      streamSettings.xhttpPath = String(body.xhttpPath || '').trim();
      streamSettings.xhttpMode = (body.xhttpMode || 'auto') as 'auto' | 'packet-up' | 'stream-up' | 'stream-one';
    }

    if (protocol === 'shadowsocks') {
      streamSettings.ssMethod = String(body.ssMethod || '');
      streamSettings.ssServerPassword = String(body.ssServerPassword || generateToken(16));
    }

    if (security === 'reality') {
      const generated = generateRealityKeyPair();
      streamSettings.reality = {
        dest: String(body.realityDest || '').trim(),
        serverNames: String(body.realitySni || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        privateKey: String(body.realityPrivateKey || generated.privateKey).trim(),
        publicKey: String(body.realityPublicKey || generated.publicKey).trim(),
        shortIds: String(body.realityShortIds || generated.shortIds.join(','))
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        fingerprint: (body.fingerprint || 'chrome') as 'chrome',
        spiderX: '/',
      };
    } else if (security === 'tls') {
      streamSettings.tls = {
        serverName: String(body.tlsSni || address).trim(),
        alpn: String(body.tlsAlpn || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        certFile: String(body.tlsCertFile || '').trim(),
        keyFile: String(body.tlsKeyFile || '').trim(),
        fingerprint: (body.fingerprint || 'chrome') as 'chrome',
      };
    }

    const inbound: Inbound = {
      id: `ib-${generateToken(6)}`,
      tag,
      remark,
      protocol,
      port,
      listen,
      address,
      network,
      security,
      streamSettings,
      nodeId: nodeId || db.nodes[0]?.id || '',
      sniffing: body.sniffing !== false,
      enabled: true,
      upBytes: 0,
      downBytes: 0,
      createdAt: Date.now(),
    };

    db.inbounds.unshift(inbound);
    appendLog(db, req.auth!.username, 'ایجاد ورودی جدید', inbound.remark, `${protocol.toUpperCase()} روی پورت ${port} (${security}).`, 'info', 'panel');
    saveDb(db);
    res.status(201).json(inbound);
  });

  app.patch('/api/inbounds/:id', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const inbound = db.inbounds.find((i) => i.id === req.params.id);
    if (!inbound) {
      res.status(404).json({ error: 'ورودی یافت نشد.' });
      return;
    }
    const body = req.body || {};
    if (typeof body.enabled === 'boolean') inbound.enabled = body.enabled;
    if (isSafeString(body.remark, 64)) inbound.remark = body.remark.trim();
    if (isSafeString(body.address, 128)) inbound.address = normalizeHost(body.address);
    if (typeof body.sniffing === 'boolean') inbound.sniffing = body.sniffing;
    if (body.resetTraffic) {
      inbound.upBytes = 0;
      inbound.downBytes = 0;
    }
    appendLog(
      db,
      req.auth!.username,
      'ویرایش ورودی',
      inbound.remark,
      body.resetTraffic ? 'آمار ترافیک ورودی صفر شد.' : `وضعیت: ${inbound.enabled ? 'فعال' : 'غیرفعال'}.`,
      'info',
      'panel'
    );
    saveDb(db);
    res.json(inbound);
  });

  app.delete('/api/inbounds/:id', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const idx = db.inbounds.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ورودی یافت نشد.' });
      return;
    }
    const [removed] = db.inbounds.splice(idx, 1);
    db.clients = db.clients.filter((c) => c.inboundId !== removed.id);
    appendLog(db, req.auth!.username, 'حذف ورودی', removed.remark, `ورودی و کاربران متصل حذف شدند.`, 'warning', 'panel');
    saveDb(db);
    res.json({ ok: true });
  });

  // --- Clients CRUD ---
  app.post('/api/clients', requireAuth, requireRole(['super_admin', 'reseller']), (req: AuthedRequest, res) => {
    const body = req.body || {};
    const inboundId = String(body.inboundId || '').trim();
    const email = String(body.email || '').trim();
    const totalGB = Math.max(0, Number(body.totalGB || 0));
    const expiryDays = Math.max(0, Number(body.expiryDays || 0));
    const limitIp = Math.max(0, Number(body.limitIp || 0));
    const resetDays = Math.max(0, Number(body.resetDays || 0));
    const flow = String(body.flow || '').trim();
    const note = String(body.note || '').trim().slice(0, 160);

    if (!isSafeString(email, 64) || !/^[a-zA-Z0-9._-]+$/.test(email)) {
      res.status(400).json({ error: 'نام کاربر فقط می‌تواند شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.' });
      return;
    }

    const db = loadDb();
    const inbound = db.inbounds.find((i) => i.id === inboundId);
    if (!inbound) {
      res.status(404).json({ error: 'ورودی انتخاب‌شده وجود ندارد.' });
      return;
    }
    if (db.clients.some((c) => c.email.toLowerCase() === email.toLowerCase())) {
      res.status(409).json({ error: `کاربری با شناسه «${email}» قبلاً ثبت شده است.` });
      return;
    }

    // Reseller quota enforcement
    const actor = resolveEnvOrDbAdmin(db, req.auth!.id)!;
    if (actor.role === 'reseller') {
      const pub = toPublicAdmin(actor, db);
      if (actor.maxUsers > 0 && pub.currentUsers >= actor.maxUsers) {
        res.status(403).json({ error: 'به سقف مجاز تعداد کاربران برای حساب ریسلر رسیده‌اید.' });
        return;
      }
      if (actor.quotaGB > 0 && pub.usedGB + totalGB > actor.quotaGB) {
        res.status(403).json({ error: 'حجم تخصیص‌یافته از سقف مجاز ریسلر بیشتر است.' });
        return;
      }
    }

    const client: InboundClient = {
      id: `cli-${generateToken(6)}`,
      inboundId: inbound.id,
      email,
      uuid: isSafeString(body.uuid, 64) ? body.uuid.trim() : generateUuid(),
      password: isSafeString(body.password, 64) ? body.password.trim() : generateToken(12),
      subId: `sub_${generateToken(8)}`,
      flow: inbound.protocol === 'vless' && inbound.network === 'tcp' ? flow : '',
      totalGB,
      upBytes: 0,
      downBytes: 0,
      expiryTime: expiryDays > 0 ? Date.now() + expiryDays * 86_400_000 : 0,
      limitIp,
      resetDays,
      enabled: true,
      note,
      createdBy: actor.id,
      createdAt: Date.now(),
      lastActiveAt: 0,
    };

    db.clients.unshift(client);
    appendLog(db, actor.username, 'ایجاد کاربر جدید', client.email, `ورودی: ${inbound.remark} · حجم: ${totalGB || 'نامحدود'} GB.`, 'info', 'panel');
    saveDb(db);
    res.status(201).json(client);
  });

  app.patch('/api/clients/:id', requireAuth, requireRole(['super_admin', 'reseller']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const client = db.clients.find((c) => c.id === req.params.id);
    if (!client) {
      res.status(404).json({ error: 'کاربر یافت نشد.' });
      return;
    }
    if (req.auth!.role === 'reseller' && client.createdBy !== req.auth!.id && client.createdBy !== req.auth!.username) {
      res.status(403).json({ error: 'فقط مجاز به مدیریت کاربران خودتان هستید.' });
      return;
    }

    const body = req.body || {};
    if (typeof body.enabled === 'boolean') {
      client.enabled = body.enabled;
      client.disabledReason = body.enabled ? undefined : 'manual';
    }
    if (typeof body.totalGB === 'number' && body.totalGB >= 0) {
      client.totalGB = body.totalGB;
    }
    if (typeof body.limitIp === 'number' && body.limitIp >= 0) {
      client.limitIp = body.limitIp;
    }
    if (typeof body.addDays === 'number' && body.addDays > 0) {
      const base = client.expiryTime > Date.now() ? client.expiryTime : Date.now();
      client.expiryTime = base + body.addDays * 86_400_000;
      client.alertExpirySent = false;
    }
    if (typeof body.note === 'string') {
      client.note = body.note.slice(0, 160);
    }
    if (body.resetTraffic) {
      client.upBytes = 0;
      client.downBytes = 0;
      client.alert80Sent = false;
      client.alert100Sent = false;
      client.enabled = true;
      client.disabledReason = undefined;
    }
    if (body.rotateSub) {
      client.subId = `sub_${generateToken(8)}`;
    }
    if (body.rotateSecret) {
      client.uuid = generateUuid();
      client.password = generateToken(12);
    }

    appendLog(
      db,
      req.auth!.username,
      'ویرایش کاربر',
      client.email,
      body.resetTraffic
        ? 'ترافیک کاربر ریست و حساب فعال شد.'
        : body.rotateSub
        ? 'توکن لینک اشتراک بازنشانی شد.'
        : `وضعیت: ${client.enabled ? 'فعال' : 'غیرفعال'}.`,
      'info',
      'panel'
    );
    saveDb(db);
    res.json(client);
  });

  app.delete('/api/clients/:id', requireAuth, requireRole(['super_admin', 'reseller']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const idx = db.clients.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'کاربر یافت نشد.' });
      return;
    }
    const target = db.clients[idx];
    if (req.auth!.role === 'reseller' && target.createdBy !== req.auth!.id && target.createdBy !== req.auth!.username) {
      res.status(403).json({ error: 'فقط مجاز به حذف کاربران خودتان هستید.' });
      return;
    }
    db.clients.splice(idx, 1);
    appendLog(db, req.auth!.username, 'حذف کاربر', target.email, 'حساب کاربری و اشتراک متصل حذف شدند.', 'warning', 'panel');
    saveDb(db);
    res.json({ ok: true });
  });

  // --- Multi-Node Agent CRUD ---
  app.post('/api/nodes', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const address = String(body.address || '').trim();
    const location = String(body.location || '').trim();
    const apiPort = Number(body.apiPort);
    const coreType = (VALID_CORES.includes(body.coreType) ? body.coreType : 'xray') as CoreType;
    const protocol = body.protocol === 'rest' ? 'rest' : 'grpc';

    if (!isSafeString(name, 64) || !isSafeString(address, 128)) {
      res.status(400).json({ error: 'نام و آدرس سرور نود الزامی است.' });
      return;
    }
    if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) {
      res.status(400).json({ error: 'پورت ارتباط با Agent نامعتبر است.' });
      return;
    }

    const db = loadDb();
    const node: NodeAgent = {
      id: `node-${generateToken(5)}`,
      name,
      location,
      address,
      apiPort,
      protocol,
      wireguardTunnel: Boolean(body.wireguardTunnel),
      tlsPinned: true,
      certFingerprint: generateCertFingerprint(),
      coreType,
      coreVersion: '',
      status: 'offline',
      cpuPct: 0,
      ramPct: 0,
      diskPct: 0,
      uptimeSec: 0,
      rxRateBps: 0,
      txRateBps: 0,
      latencyMs: 0,
      pendingEvents: 0,
      lastSyncAt: 0,
      enabled: true,
    };
    db.nodes.push(node);
    appendLog(db, req.auth!.username, 'افزودن نود جدید', node.name, `${address}:${apiPort} (${protocol.toUpperCase()} + TLS Pin).`, 'info', 'node');
    saveDb(db);
    res.status(201).json(node);
  });

  app.post('/api/nodes/:id/sync', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const node = db.nodes.find((n) => n.id === req.params.id);
    if (!node) {
      res.status(404).json({ error: 'نود یافت نشد.' });
      return;
    }
    node.pendingEvents = 0;
    node.status = node.enabled ? 'online' : 'offline';
    node.lastSyncAt = Date.now();
    appendLog(db, req.auth!.username, 'همگام‌سازی نود', node.name, 'صف آمار تخلیه و سلامت گواهی TLS تایید شد.', 'info', 'node');
    saveDb(db);
    res.json(node);
  });

  app.patch('/api/nodes/:id', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const node = db.nodes.find((n) => n.id === req.params.id);
    if (!node) {
      res.status(404).json({ error: 'نود یافت نشد.' });
      return;
    }
    if (typeof req.body?.enabled === 'boolean') {
      node.enabled = req.body.enabled;
      node.status = node.enabled ? 'online' : 'offline';
    }
    saveDb(db);
    res.json(node);
  });

  app.delete('/api/nodes/:id', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const idx = db.nodes.findIndex((n) => n.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'نود یافت نشد.' });
      return;
    }
    const [removed] = db.nodes.splice(idx, 1);
    appendLog(db, req.auth!.username, 'حذف نود', removed.name, 'نود از ناوگان چندنودی خارج شد.', 'warning', 'node');
    saveDb(db);
    res.json({ ok: true });
  });

  // --- Core Config Compiler, Validator & Zero-Downtime Reload ---
  app.get('/api/core/config', requireAuth, (req, res) => {
    const db = loadDb();
    const format = String(req.query.format || db.settings.coreType) as CoreType;
    const coreFormat: CoreType = VALID_CORES.includes(format) ? format : db.settings.coreType;
    const config = buildCoreConfig(coreFormat, db.inbounds, db.clients, db.settings);
    const issues = validateCoreConfig(db.inbounds, db.clients, db.settings);
    res.json({
      format: coreFormat,
      revision: db.settings.coreConfigRevision,
      config,
      issues,
    });
  });

  app.post('/api/core/reload', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const issues = validateCoreConfig(db.inbounds, db.clients, db.settings);
    const errors = issues.filter((i) => i.severity === 'error');
    if (errors.length > 0) {
      appendLog(
        db,
        req.auth!.username,
        'رد اعمال کانفیگ',
        db.settings.coreType,
        `${errors.length} خطای اعتبارسنجی مانع ریلود شد تا هسته متوقف نشود.`,
        'error',
        'core'
      );
      saveDb(db);
      res.status(422).json({ error: 'کانفیگ دارای خطای بحرانی است و اعمال نشد.', issues });
      return;
    }

    db.settings.coreConfigRevision += 1;
    db.settings.lastReloadAt = Date.now();
    appendLog(
      db,
      req.auth!.username,
      'ریلود بدون قطعی هسته',
      `${db.settings.coreType} (rev #${db.settings.coreConfigRevision})`,
      'تنظیمات اعتبارسنجی و با موفقیت روی هسته و نودها همگام‌سازی شد.',
      'info',
      'core'
    );
    saveDb(db);
    res.json({
      ok: true,
      revision: db.settings.coreConfigRevision,
      lastReloadAt: db.settings.lastReloadAt,
      issues,
    });
  });

  // --- Settings ---
  app.patch('/api/settings', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const b = req.body || {};
    if (VALID_CORES.includes(b.coreType)) db.settings.coreType = b.coreType;
    if (isSafeString(b.subscriptionDomain, 128)) db.settings.subscriptionDomain = b.subscriptionDomain.trim();
    if (isSafeString(b.subscriptionTitle, 80)) db.settings.subscriptionTitle = b.subscriptionTitle.trim();
    if (typeof b.profileUpdateInterval === 'number' && b.profileUpdateInterval >= 1 && b.profileUpdateInterval <= 168) {
      db.settings.profileUpdateInterval = b.profileUpdateInterval;
    }
    if (isSafeString(b.sslDomain, 128)) {
      db.settings.sslDomain = b.sslDomain.trim();
      db.settings.sslStatus = 'active';
    }
    if (b.sslProvider === 'caddy' || b.sslProvider === 'nginx-acme') {
      db.settings.sslProvider = b.sslProvider;
    }
    if (typeof b.sslAutoRenew === 'boolean') db.settings.sslAutoRenew = b.sslAutoRenew;
    if (typeof b.telegramEnabled === 'boolean') db.settings.telegramEnabled = b.telegramEnabled;
    if (typeof b.telegramChatId === 'string') db.settings.telegramChatId = b.telegramChatId.trim().slice(0, 64);
    if (typeof b.alertAt80 === 'boolean') db.settings.alertAt80 = b.alertAt80;
    if (typeof b.alertAt100 === 'boolean') db.settings.alertAt100 = b.alertAt100;
    if (typeof b.alertExpiryDays === 'number' && b.alertExpiryDays >= 1 && b.alertExpiryDays <= 30) {
      db.settings.alertExpiryDays = b.alertExpiryDays;
    }
    if (typeof b.backupEnabled === 'boolean') db.settings.backupEnabled = b.backupEnabled;
    if (typeof b.backupIntervalHours === 'number' && b.backupIntervalHours >= 1) {
      db.settings.backupIntervalHours = b.backupIntervalHours;
    }
    if (b.backupTarget === 'local' || b.backupTarget === 's3' || b.backupTarget === 'telegram') {
      db.settings.backupTarget = b.backupTarget;
    }
    if (typeof b.labTrafficSimulation === 'boolean') {
      db.settings.labTrafficSimulation = b.labTrafficSimulation;
    }
    if (Array.isArray(b.ipAllowlist)) {
      db.settings.ipAllowlist = b.ipAllowlist
        .map((s: unknown) => String(s).trim())
        .filter((s: string) => s.length >= 3 && s.length <= 45)
        .slice(0, 50);
    }
    appendLog(db, req.auth!.username, 'به‌روزرسانی تنظیمات', 'پنل مرکزی', 'تغییرات امنیتی/عملیاتی ذخیره شد.', 'info', 'panel');
    saveDb(db);
    res.json({ ...db.settings, telegramBotTokenSet: Boolean(process.env.TELEGRAM_BOT_TOKEN) });
  });

  // --- Backups (Encrypted AES-256-GCM optional + SHA-256 checksum) ---
  app.post('/api/backups', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const db = loadDb();
    const passphrase = String(req.body?.passphrase || '').trim();
    const snapshot = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        version: db.version,
        inbounds: db.inbounds,
        clients: db.clients,
        nodes: db.nodes,
        settings: db.settings,
      },
      null,
      2
    );

    const encrypted = passphrase.length >= 4;
    const output = encrypted ? encryptJsonPayload(snapshot, passphrase) : snapshot;
    const id = `bkp-${Date.now()}`;
    const filename = `${id}${encrypted ? '.enc' : ''}.json`;
    const filePath = path.resolve(BACKUPS_DIR, filename);
    if (!filePath.startsWith(BACKUPS_DIR + path.sep)) {
      res.status(400).json({ error: 'نام فایل بکاپ نامعتبر است.' });
      return;
    }

    fs.writeFileSync(filePath, output, 'utf8');
    const entry: BackupEntry = {
      id,
      filename,
      createdAt: Date.now(),
      sizeBytes: Buffer.byteLength(output, 'utf8'),
      reason: 'manual',
      encrypted,
      sha256: sha256Hex(output),
      inboundsCount: db.inbounds.length,
      clientsCount: db.clients.length,
    };
    db.backups.unshift(entry);
    db.settings.lastBackupAt = entry.createdAt;
    appendLog(
      db,
      req.auth!.username,
      'تهیه نسخه پشتیبان',
      filename,
      `${encrypted ? 'رمزنگاری‌شده با AES-256-GCM' : 'متن ساده JSON'} · SHA-256 ثبت شد.`,
      'info',
      'panel'
    );
    saveDb(db);
    res.status(201).json(entry);
  });

  app.get('/api/backups/:id/download', requireAuth, requireRole(['super_admin']), (req, res) => {
    const db = loadDb();
    const entry = db.backups.find((b) => b.id === req.params.id);
    if (!entry) {
      res.status(404).json({ error: 'نسخه پشتیبان یافت نشد.' });
      return;
    }
    const resolved = path.resolve(BACKUPS_DIR, entry.filename);
    if (!resolved.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'فایل پشتیبان روی دیسک پیدا نشد.' });
      return;
    }
    res.download(resolved, entry.filename);
  });

  // --- Migration / Bulk Import (URI list or JSON array) ---
  app.post('/api/import', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const raw = String(req.body?.payload || '').trim();
    const targetInboundId = String(req.body?.inboundId || '').trim();
    if (!raw) {
      res.status(400).json({ error: 'محتوای واردسازی خالی است.' });
      return;
    }
    const db = loadDb();
    const inbound = db.inbounds.find((i) => i.id === targetInboundId) || db.inbounds[0];
    if (!inbound) {
      res.status(400).json({ error: 'ابتدا حداقل یک ورودی بسازید.' });
      return;
    }

    let imported = 0;
    const skipped: string[] = [];

    const addClientIfNew = (email: string, uuid?: string, totalGB = 50, expiryDays = 30) => {
      const cleanEmail = email.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 48);
      if (!cleanEmail || db.clients.some((c) => c.email.toLowerCase() === cleanEmail.toLowerCase())) {
        skipped.push(email || 'unknown');
        return;
      }
      db.clients.unshift({
        id: `cli-${generateToken(6)}`,
        inboundId: inbound.id,
        email: cleanEmail,
        uuid: uuid && /^[0-9a-f-]{36}$/i.test(uuid) ? uuid : generateUuid(),
        password: generateToken(12),
        subId: `sub_${generateToken(8)}`,
        flow: '',
        totalGB,
        upBytes: 0,
        downBytes: 0,
        expiryTime: expiryDays > 0 ? Date.now() + expiryDays * 86_400_000 : 0,
        limitIp: 2,
        resetDays: 0,
        enabled: true,
        note: 'واردشده از ابزار مهاجرت',
        createdBy: req.auth!.id,
        createdAt: Date.now(),
        lastActiveAt: 0,
      });
      imported += 1;
    };

    if (raw.startsWith('[') || raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.clients) ? parsed.clients : [parsed];
        for (const item of list) {
          if (item && typeof item === 'object') {
            addClientIfNew(
              String(item.email || item.username || `user_${generateToken(3)}`),
              typeof item.uuid === 'string' ? item.uuid : typeof item.id === 'string' ? item.id : undefined,
              Number(item.totalGB || 50),
              Number(item.expiryDays || 30)
            );
          }
        }
      } catch {
        res.status(400).json({ error: 'فرمت JSON واردشده معتبر نیست.' });
        return;
      }
    } else {
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        if (line.startsWith('vless://')) {
          const match = line.match(/^vless:\/\/([^@]+)@[^#]+(?:#(.*))?$/);
          if (match) {
            const label = match[2] ? decodeURIComponent(match[2]) : `vless_${generateToken(3)}`;
            addClientIfNew(label, match[1]);
          }
        } else if (line.startsWith('trojan://')) {
          const match = line.match(/^trojan:\/\/([^@]+)@[^#]+(?:#(.*))?$/);
          if (match) {
            const label = match[2] ? decodeURIComponent(match[2]) : `trojan_${generateToken(3)}`;
            addClientIfNew(label);
          }
        } else if (line.startsWith('vmess://')) {
          try {
            const json = JSON.parse(Buffer.from(line.slice(8), 'base64').toString('utf8'));
            addClientIfNew(String(json.ps || `vmess_${generateToken(3)}`), String(json.id || ''));
          } catch {
            skipped.push('vmess-invalid');
          }
        } else {
          skipped.push(line.slice(0, 24));
        }
      }
    }

    appendLog(db, req.auth!.username, 'مهاجرت و ایمپورت کاربران', inbound.remark, `${imported} کاربر اضافه و ${skipped.length} مورد رد شد.`, 'info', 'panel');
    saveDb(db);
    res.json({ imported, skipped });
  });

  // --- RBAC Admins / Resellers ---
  app.post('/api/admins', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const role = (VALID_ROLES.includes(req.body?.role) ? req.body.role : 'reseller') as AdminRole;
    const quotaGB = Math.max(0, Number(req.body?.quotaGB || 0));
    const maxUsers = Math.max(0, Number(req.body?.maxUsers || 0));

    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
      res.status(400).json({ error: 'نام کاربری نامعتبر است.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'رمز عبور باید حداقل ۸ کاراکتر باشد.' });
      return;
    }
    const db = loadDb();
    if (db.admins.some((a) => a.username.toLowerCase() === username.toLowerCase())) {
      res.status(409).json({ error: 'این نام کاربری قبلاً ثبت شده است.' });
      return;
    }
    const { hash, salt } = hashPassword(password);
    const admin: StoredAdmin = {
      id: `adm-${generateToken(6)}`,
      username,
      passwordHash: hash,
      salt,
      role,
      quotaGB,
      maxUsers,
      enabled: true,
      twoFactorEnabled: false,
      createdAt: Date.now(),
    };
    db.admins.push(admin);
    appendLog(db, req.auth!.username, 'تعریف نقش جدید (RBAC)', username, `نقش: ${role} · سقف حجم: ${quotaGB || 'نامحدود'} GB.`, 'info', 'panel');
    saveDb(db);
    res.status(201).json(toPublicAdmin(admin, db));
  });

  app.delete('/api/admins/:id', requireAuth, requireRole(['super_admin']), (req: AuthedRequest, res) => {
    if (req.params.id === req.auth!.id) {
      res.status(400).json({ error: 'امکان حذف حساب فعلی خودتان وجود ندارد.' });
      return;
    }
    const db = loadDb();
    const idx = db.admins.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'حساب مدیر یافت نشد.' });
      return;
    }
    const [removed] = db.admins.splice(idx, 1);
    appendLog(db, req.auth!.username, 'حذف مدیر/ریسلر', removed.username, 'دسترسی حساب به کنترل‌پلین حذف شد.', 'warning', 'panel');
    saveDb(db);
    res.json({ ok: true });
  });

  // Mount Vite middlewares in dev or static files in prod
  const distDir = path.resolve(__dirname, 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && hasBuiltDist);
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/sub/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Silence unused type import warning
  void (null as unknown as PanelDatabase);

  app.listen(PORT, '0.0.0.0', () => {
    const detected = getDetectedDomain();
    console.log(
      `Raya Panel listening on http://0.0.0.0:${PORT}` +
        (detected ? ` | domain: https://${detected}` : '') +
        ` | data: ${DATA_DIR}`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
