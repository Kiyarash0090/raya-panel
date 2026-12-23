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

export const DATA_DIR = path.resolve(
  (process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.DATA_DIR || '').trim() ||
    path.resolve(process.cwd(), 'data')
);
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const DB_PATH = path.resolve(DATA_DIR, 'panel-db.json');

export function getDetectedDomain(): string {
  const raw =
    process.env.RAILWAY_PUBLIC_DOMAIN ||
    process.env.PUBLIC_DOMAIN ||
    process.env.APP_URL ||
    '';
  return raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

export function createEmptySettings(): PanelSettings {
  const detectedDomain = getDetectedDomain();
  return {
    coreType: 'xray',
    coreConfigRevision: 0,
    lastReloadAt: 0,
    subscriptionDomain: detectedDomain,
    subscriptionTitle: '',
    profileUpdateInterval: 0,
    sslDomain: detectedDomain,
    sslProvider: 'caddy',
    sslAutoRenew: false,
    sslStatus: detectedDomain ? 'active' : 'unconfigured',
    sslExpiresAt: 0,
    telegramEnabled: false,
    telegramChatId: '',
    telegramBotTokenSet: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    alertAt80: false,
    alertAt100: false,
    alertExpiryDays: 0,
    backupEnabled: false,
    backupIntervalHours: 0,
    backupTarget: 'local',
    lastBackupAt: 0,
    panelPort: Number(process.env.PORT || 3000),
    ipAllowlist: [],
    rateLimitPerMin: 0,
    labTrafficSimulation: false,
    xrayApiPort: 0,
    syncIntervalSec: 0,
  };
}

function buildEmptyDatabase(): PanelDatabase {
  return {
    version: 1,
    admins: [],
    inbounds: [],
    clients: [],
    nodes: [],
    trafficSeries: [],
    logs: [],
    settings: createEmptySettings(),
    backups: [],
  };
}

let cachedDb: PanelDatabase | null = null;

export function loadDb(): PanelDatabase {
  if (cachedDb) return cachedDb;
  const detectedDomain = getDetectedDomain();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as PanelDatabase;
      parsed.settings.telegramBotTokenSet = Boolean(process.env.TELEGRAM_BOT_TOKEN);
      if (detectedDomain) {
        if (!parsed.settings.subscriptionDomain) parsed.settings.subscriptionDomain = detectedDomain;
        if (!parsed.settings.sslDomain) {
          parsed.settings.sslDomain = detectedDomain;
          parsed.settings.sslStatus = 'active';
        }
      }
      parsed.settings.panelPort = Number(process.env.PORT || parsed.settings.panelPort || 3000);
      cachedDb = parsed;
      return cachedDb;
    } catch {
      // Fallback to clean in-memory database if file is corrupted
    }
  }
  cachedDb = buildEmptyDatabase();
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

    if (db.settings.labTrafficSimulation) {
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
  return { changed: tickUp > 0 || tickDown > 0 || disabledNow.length > 0 || warningsNow.length > 0, disabledNow, warningsNow };
}
