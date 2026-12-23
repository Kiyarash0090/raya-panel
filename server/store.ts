import fs from 'fs';
import path from 'path';
import type {
  AdminAccountPublic,
  AdminRole,
  AuditLog,
  BackupEntry,
  Inbound,
  InboundClient,
  LogLevel,
  LogSource,
  NodeAgent,
  PanelSettings,
  TrafficPoint,
} from '../src/types.ts';
import {
  generateCertFingerprint,
  generateRealityKeyPair,
  generateToken,
  generateUuid,
} from './crypto.ts';

export interface StoredAdmin {
  id: string;
  username: string;
  passwordHash: string;
  salt: string;
  role: AdminRole;
  quotaGB: number;
  maxUsers: number;
  enabled: boolean;
  twoFactorEnabled: boolean;
  twoFactorSecret?: string;
  createdAt: number;
}

export interface PanelDatabase {
  version: number;
  admins: StoredAdmin[];
  inbounds: Inbound[];
  clients: InboundClient[];
  nodes: NodeAgent[];
  trafficSeries: TrafficPoint[];
  logs: AuditLog[];
  settings: PanelSettings;
  backups: BackupEntry[];
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const DB_PATH = path.resolve(DATA_DIR, 'panel-db.json');

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

function buildSeedDatabase(): PanelDatabase {
  const now = Date.now();
  const realityKeys = generateRealityKeyPair();

  const localNodeId = 'node-local-01';
  const deNodeId = 'node-de-fra-02';
  const nlNodeId = 'node-nl-ams-03';

  const ibRealityId = 'ib-vless-reality-443';
  const ibWsTlsId = 'ib-vless-ws-2053';
  const ibTrojanGrpcId = 'ib-trojan-grpc-8443';

  const nodes: NodeAgent[] = [
    {
      id: localNodeId,
      name: 'سرور مرکزی (تهران / لبه)',
      location: 'Local Primary',
      address: '127.0.0.1',
      apiPort: 62789,
      protocol: 'grpc',
      wireguardTunnel: false,
      tlsPinned: true,
      certFingerprint: generateCertFingerprint(),
      coreType: 'xray',
      coreVersion: '25.1.30',
      status: 'online',
      cpuPct: 24,
      ramPct: 41,
      diskPct: 33,
      uptimeSec: 18 * 86400 + 6 * 3600 + 420,
      rxRateBps: 42 * MB,
      txRateBps: 58 * MB,
      latencyMs: 3,
      pendingEvents: 0,
      lastSyncAt: now - 5_000,
      enabled: true,
    },
    {
      id: deNodeId,
      name: 'نود فرانکفورت (EU-FRA-01)',
      location: 'Frankfurt, DE',
      address: 'fra01.raya-edge.example',
      apiPort: 62050,
      protocol: 'grpc',
      wireguardTunnel: true,
      tlsPinned: true,
      certFingerprint: generateCertFingerprint(),
      coreType: 'xray',
      coreVersion: '25.1.30',
      status: 'online',
      cpuPct: 37,
      ramPct: 54,
      diskPct: 48,
      uptimeSec: 32 * 86400 + 11 * 3600,
      rxRateBps: 84 * MB,
      txRateBps: 92 * MB,
      latencyMs: 64,
      pendingEvents: 0,
      lastSyncAt: now - 12_000,
      enabled: true,
    },
    {
      id: nlNodeId,
      name: 'نود آمستردام (EU-AMS-02)',
      location: 'Amsterdam, NL',
      address: 'ams02.raya-edge.example',
      apiPort: 62050,
      protocol: 'rest',
      wireguardTunnel: true,
      tlsPinned: true,
      certFingerprint: generateCertFingerprint(),
      coreType: 'sing-box',
      coreVersion: '1.11.4',
      status: 'degraded',
      cpuPct: 68,
      ramPct: 71,
      diskPct: 52,
      uptimeSec: 7 * 86400 + 4 * 3600,
      rxRateBps: 19 * MB,
      txRateBps: 24 * MB,
      latencyMs: 148,
      pendingEvents: 3,
      lastSyncAt: now - 95_000,
      enabled: true,
    },
  ];

  const inbounds: Inbound[] = [
    {
      id: ibRealityId,
      tag: 'vless-reality-443',
      remark: 'VLESS-Reality-DE',
      protocol: 'vless',
      port: 443,
      listen: '0.0.0.0',
      address: 'fra01.raya-edge.example',
      network: 'tcp',
      security: 'reality',
      streamSettings: {
        reality: {
          dest: 'www.microsoft.com:443',
          serverNames: ['www.microsoft.com', 'addons.mozilla.org'],
          privateKey: realityKeys.privateKey,
          publicKey: realityKeys.publicKey,
          shortIds: realityKeys.shortIds,
          fingerprint: 'chrome',
          spiderX: '/',
        },
      },
      nodeId: deNodeId,
      sniffing: true,
      enabled: true,
      upBytes: Math.round(48.6 * GB),
      downBytes: Math.round(312.4 * GB),
      createdAt: now - 25 * DAY,
    },
    {
      id: ibWsTlsId,
      tag: 'vless-ws-2053',
      remark: 'VLESS-WS-CDN',
      protocol: 'vless',
      port: 2053,
      listen: '0.0.0.0',
      address: 'cdn.raya-edge.example',
      network: 'ws',
      security: 'tls',
      streamSettings: {
        wsPath: '/rayaws',
        wsHost: 'cdn.raya-edge.example',
        tls: {
          serverName: 'cdn.raya-edge.example',
          alpn: ['h2', 'http/1.1'],
          certFile: '/etc/ssl/raya/fullchain.pem',
          keyFile: '/etc/ssl/raya/privkey.pem',
          fingerprint: 'chrome',
        },
      },
      nodeId: localNodeId,
      sniffing: true,
      enabled: true,
      upBytes: Math.round(22.1 * GB),
      downBytes: Math.round(145.8 * GB),
      createdAt: now - 18 * DAY,
    },
    {
      id: ibTrojanGrpcId,
      tag: 'trojan-grpc-8443',
      remark: 'Trojan-gRPC-NL',
      protocol: 'trojan',
      port: 8443,
      listen: '0.0.0.0',
      address: 'ams02.raya-edge.example',
      network: 'grpc',
      security: 'tls',
      streamSettings: {
        grpcServiceName: 'raya-grpc-svc',
        tls: {
          serverName: 'ams02.raya-edge.example',
          alpn: ['h2'],
          certFile: '/etc/ssl/raya/ams-fullchain.pem',
          keyFile: '/etc/ssl/raya/ams-privkey.pem',
          fingerprint: 'firefox',
        },
      },
      nodeId: nlNodeId,
      sniffing: true,
      enabled: true,
      upBytes: Math.round(11.4 * GB),
      downBytes: Math.round(78.2 * GB),
      createdAt: now - 10 * DAY,
    },
  ];

  const clients: InboundClient[] = [
    {
      id: 'cli-01',
      inboundId: ibRealityId,
      email: 'ali.rezaei',
      uuid: generateUuid(),
      password: generateToken(10),
      subId: 'sub_ali_' + generateToken(6),
      flow: 'xtls-rprx-vision',
      totalGB: 100,
      upBytes: Math.round(8.2 * GB),
      downBytes: Math.round(34.6 * GB),
      expiryTime: now + 22 * DAY,
      limitIp: 3,
      resetDays: 30,
      enabled: true,
      note: 'اشتراک تیم فنی',
      createdBy: 'system',
      createdAt: now - 12 * DAY,
      lastActiveAt: now - 60_000,
    },
    {
      id: 'cli-02',
      inboundId: ibRealityId,
      email: 'sara.mohammadi',
      uuid: generateUuid(),
      password: generateToken(10),
      subId: 'sub_sara_' + generateToken(6),
      flow: 'xtls-rprx-vision',
      totalGB: 50,
      upBytes: Math.round(6.9 * GB),
      downBytes: Math.round(36.4 * GB), // 86.6% -> warning!
      expiryTime: now + 5 * DAY,
      limitIp: 2,
      resetDays: 30,
      enabled: true,
      note: 'هشدار مصرف بیش از ۸۰٪',
      createdBy: 'system',
      createdAt: now - 25 * DAY,
      lastActiveAt: now - 180_000,
      alert80Sent: true,
    },
    {
      id: 'cli-03',
      inboundId: ibWsTlsId,
      email: 'mohammad.karimi',
      uuid: generateUuid(),
      password: generateToken(10),
      subId: 'sub_mk_' + generateToken(6),
      flow: '',
      totalGB: 80,
      upBytes: Math.round(5.4 * GB),
      downBytes: Math.round(29.1 * GB),
      expiryTime: now + 18 * DAY,
      limitIp: 4,
      resetDays: 0,
      enabled: true,
      createdBy: 'system',
      createdAt: now - 10 * DAY,
      lastActiveAt: now - 90_000,
    },
    {
      id: 'cli-04',
      inboundId: ibRealityId,
      email: 'neda.hosseini',
      uuid: generateUuid(),
      password: generateToken(10),
      subId: 'sub_neda_' + generateToken(6),
      flow: 'xtls-rprx-vision',
      totalGB: 30,
      upBytes: Math.round(4.1 * GB),
      downBytes: Math.round(26.2 * GB), // Over quota -> auto disabled
      expiryTime: now + 9 * DAY,
      limitIp: 1,
      resetDays: 30,
      enabled: false,
      disabledReason: 'quota',
      note: 'قطع خودکار پس از اتمام حجم',
      createdBy: 'system',
      createdAt: now - 20 * DAY,
      lastActiveAt: now - 2 * DAY,
      alert80Sent: true,
      alert100Sent: true,
    },
    {
      id: 'cli-05',
      inboundId: ibTrojanGrpcId,
      email: 'amir.tavasoli',
      uuid: generateUuid(),
      password: generateToken(12),
      subId: 'sub_amir_' + generateToken(6),
      flow: '',
      totalGB: 150,
      upBytes: Math.round(11.8 * GB),
      downBytes: Math.round(58.9 * GB),
      expiryTime: now + 45 * DAY,
      limitIp: 5,
      resetDays: 30,
      enabled: true,
      note: 'پلن سازمانی',
      createdBy: 'system',
      createdAt: now - 14 * DAY,
      lastActiveAt: now - 240_000,
    },
    {
      id: 'cli-06',
      inboundId: ibWsTlsId,
      email: 'farhad.shokri',
      uuid: generateUuid(),
      password: generateToken(10),
      subId: 'sub_fsh_' + generateToken(6),
      flow: '',
      totalGB: 40,
      upBytes: Math.round(3.1 * GB),
      downBytes: Math.round(14.2 * GB),
      expiryTime: now - 1 * DAY, // Expired -> auto disabled
      limitIp: 2,
      resetDays: 0,
      enabled: false,
      disabledReason: 'expired',
      note: 'پایان تاریخ انقضا',
      createdBy: 'system',
      createdAt: now - 31 * DAY,
      lastActiveAt: now - 1 * DAY,
      alertExpirySent: true,
    },
  ];

  // Build 16 hourly traffic points
  const trafficSeries: TrafficPoint[] = Array.from({ length: 16 }, (_, idx) => {
    const ts = now - (15 - idx) * 60 * 60 * 1000;
    const d = new Date(ts);
    const label = `${String(d.getHours()).padStart(2, '0')}:00`;
    const wave = Math.sin((idx / 15) * Math.PI * 2) * 0.35 + 0.75;
    const downBytes = Math.round((2.4 + wave * 3.1 + (idx % 3) * 0.45) * GB);
    const upBytes = Math.round(downBytes * 0.22);
    return {
      timestamp: ts,
      label,
      upBytes,
      downBytes,
      activeUsers: Math.max(2, Math.round(4 + wave * 2)),
    };
  });

  const logs: AuditLog[] = [
    {
      id: 'log-01',
      timestamp: now - 3 * 60 * 1000,
      actor: 'core-watcher',
      action: 'اعمال محدودیت حجم',
      target: 'neda.hosseini',
      detail: 'مصرف به ۳۰.۳ از ۳۰ گیگابایت رسید؛ دسترسی به‌صورت خودکار قطع شد.',
      level: 'warning',
      source: 'core',
    },
    {
      id: 'log-02',
      timestamp: now - 9 * 60 * 1000,
      actor: 'node-agent',
      action: 'تأخیر همگام‌سازی نود',
      target: 'نود آمستردام (EU-AMS-02)',
      detail: '۳ رویداد مصرف در صف انتظار است؛ ارتباط از طریق WireGuard برقرار می‌شود.',
      level: 'warning',
      source: 'node',
    },
    {
      id: 'log-03',
      timestamp: now - 28 * 60 * 1000,
      actor: 'system',
      action: 'اعتبارسنجی و ریلود هسته',
      target: 'Xray-core (rev #14)',
      detail: 'کانفیگ بدون خطا اعتبارسنجی و با کمترین قطعی اعمال شد.',
      level: 'info',
      source: 'core',
    },
    {
      id: 'log-04',
      timestamp: now - 65 * 60 * 1000,
      actor: 'scheduler',
      action: 'هشدار مصرف ۸۰٪',
      target: 'sara.mohammadi',
      detail: 'مصرف کاربر به ۸۶.۶٪ رسید؛ آماده ارسال اعلان تلگرام.',
      level: 'info',
      source: 'panel',
    },
    {
      id: 'log-05',
      timestamp: now - 140 * 60 * 1000,
      actor: 'core-watcher',
      action: 'پایان اعتبار زمانی',
      target: 'farhad.shokri',
      detail: 'تاریخ انقضای کاربر گذشته است؛ حساب غیرفعال شد.',
      level: 'error',
      source: 'core',
    },
  ];

  const settings: PanelSettings = {
    coreType: 'xray',
    coreConfigRevision: 14,
    lastReloadAt: now - 28 * 60 * 1000,
    subscriptionDomain: 'sub.raya-edge.example',
    subscriptionTitle: 'اشتراک رایا پنل',
    profileUpdateInterval: 12,
    sslDomain: 'panel.raya-edge.example',
    sslProvider: 'caddy',
    sslAutoRenew: true,
    sslStatus: 'active',
    sslExpiresAt: now + 68 * DAY,
    telegramEnabled: false,
    telegramChatId: '',
    telegramBotTokenSet: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    alertAt80: true,
    alertAt100: true,
    alertExpiryDays: 3,
    backupEnabled: true,
    backupIntervalHours: 24,
    backupTarget: 'local',
    lastBackupAt: now - 6 * 60 * 60 * 1000,
    panelPort: 3000,
    ipAllowlist: [],
    rateLimitPerMin: 30,
    labTrafficSimulation: true,
    xrayApiPort: 62789,
    syncIntervalSec: 15,
  };

  return {
    version: 1,
    admins: [],
    inbounds,
    clients,
    nodes,
    trafficSeries,
    logs,
    settings,
    backups: [],
  };
}

let cachedDb: PanelDatabase | null = null;

export function loadDb(): PanelDatabase {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PanelDatabase;
      parsed.settings.telegramBotTokenSet = Boolean(process.env.TELEGRAM_BOT_TOKEN);
      cachedDb = parsed;
      return cachedDb;
    } catch {
      // Fallback to fresh seed if corrupted
    }
  }
  cachedDb = buildSeedDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: PanelDatabase): void {
  ensureDirs();
  cachedDb = db;
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function appendLog(
  db: PanelDatabase,
  actor: string,
  action: string,
  target: string,
  detail: string,
  level: LogLevel = 'info',
  source: LogSource = 'panel'
): void {
  const entry: AuditLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    actor,
    action,
    target,
    detail,
    level,
    source,
  };
  db.logs.unshift(entry);
  if (db.logs.length > 250) {
    db.logs = db.logs.slice(0, 250);
  }
}

export function toPublicAdmin(admin: StoredAdmin, db: PanelDatabase): AdminAccountPublic {
  const ownedClients = db.clients.filter((c) => c.createdBy === admin.id || c.createdBy === admin.username);
  const usedBytes = ownedClients.reduce((sum, c) => sum + c.upBytes + c.downBytes, 0);
  return {
    id: admin.id,
    username: admin.username,
    role: admin.role,
    quotaGB: admin.quotaGB,
    usedGB: Number((usedBytes / GB).toFixed(2)),
    maxUsers: admin.maxUsers,
    currentUsers: ownedClients.length,
    enabled: admin.enabled,
    twoFactorEnabled: admin.twoFactorEnabled,
    createdAt: admin.createdAt,
  };
}

export function collectTrafficTick(db: PanelDatabase, force = false): {
  changed: boolean;
  disabledNow: string[];
  warningsNow: string[];
} {
  const disabledNow: string[] = [];
  const warningsNow: string[] = [];
  if (!force && !db.settings.labTrafficSimulation) {
    return { changed: false, disabledNow, warningsNow };
  }

  const now = Date.now();
  let tickUp = 0;
  let tickDown = 0;
  let activeCount = 0;

  for (const client of db.clients) {
    if (!client.enabled) continue;
    activeCount += 1;

    // Auto-expiry enforcement
    if (client.expiryTime > 0 && client.expiryTime <= now) {
      client.enabled = false;
      client.disabledReason = 'expired';
      if (!client.alertExpirySent) {
        client.alertExpirySent = true;
        appendLog(
          db,
          'core-watcher',
          'قطع خودکار (انقضا)',
          client.email,
          'تاریخ اعتبار کاربر به پایان رسید و حساب غیرفعال شد.',
          'warning',
          'core'
        );
      }
      disabledNow.push(client.email);
      continue;
    }

    // Simulated lab traffic delta (scaled gently so quotas are testable)
    const upDelta = Math.round((4 + Math.random() * 18) * MB);
    const downDelta = Math.round((24 + Math.random() * 96) * MB);
    client.upBytes += upDelta;
    client.downBytes += downDelta;
    client.lastActiveAt = now;
    tickUp += upDelta;
    tickDown += downDelta;

    const inbound = db.inbounds.find((i) => i.id === client.inboundId);
    if (inbound) {
      inbound.upBytes += upDelta;
      inbound.downBytes += downDelta;
    }

    if (client.totalGB > 0) {
      const totalBytes = client.totalGB * GB;
      const usedBytes = client.upBytes + client.downBytes;
      const pct = (usedBytes / totalBytes) * 100;

      if (pct >= 100) {
        client.enabled = false;
        client.disabledReason = 'quota';
        if (!client.alert100Sent) {
          client.alert100Sent = true;
          appendLog(
            db,
            'core-watcher',
            'قطع خودکار (اتمام حجم)',
            client.email,
            `مصرف کاربر به ${client.totalGB} گیگابایت رسید و دسترسی قطع شد.`,
            'warning',
            'core'
          );
        }
        disabledNow.push(client.email);
      } else if (pct >= 80 && !client.alert80Sent && db.settings.alertAt80) {
        client.alert80Sent = true;
        warningsNow.push(client.email);
        appendLog(
          db,
          'scheduler',
          'هشدار مصرف ۸۰٪',
          client.email,
          `مصرف به ${pct.toFixed(1)}٪ سقف مجاز رسید.`,
          'info',
          'panel'
        );
      }
    }
  }

  // Update node metrics smoothly
  for (const node of db.nodes) {
    if (!node.enabled) continue;
    if (node.status !== 'offline') {
      node.cpuPct = Math.max(8, Math.min(92, Math.round(node.cpuPct + (Math.random() - 0.5) * 8)));
      node.ramPct = Math.max(20, Math.min(90, Math.round(node.ramPct + (Math.random() - 0.5) * 4)));
      node.rxRateBps = Math.max(4 * MB, Math.round(node.rxRateBps + (Math.random() - 0.45) * 8 * MB));
      node.txRateBps = Math.max(5 * MB, Math.round(node.txRateBps + (Math.random() - 0.45) * 10 * MB));
      node.lastSyncAt = now;
      node.uptimeSec += 15;
    }
  }

  if (tickUp > 0 || tickDown > 0) {
    const last = db.trafficSeries[db.trafficSeries.length - 1];
    const d = new Date(now);
    const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (last && now - last.timestamp < 5 * 60 * 1000) {
      last.upBytes += tickUp;
      last.downBytes += tickDown;
      last.activeUsers = activeCount;
    } else {
      db.trafficSeries.push({
        timestamp: now,
        label,
        upBytes: tickUp,
        downBytes: tickDown,
        activeUsers: activeCount,
      });
      if (db.trafficSeries.length > 24) {
        db.trafficSeries = db.trafficSeries.slice(-24);
      }
    }
  }

  saveDb(db);
  return { changed: true, disabledNow, warningsNow };
}
