export type ProtocolType = 'vless' | 'vmess' | 'trojan' | 'shadowsocks';
export type CoreType = 'xray' | 'sing-box';
export type NetworkType = 'tcp' | 'ws' | 'grpc' | 'xhttp' | 'httpupgrade';
export type SecurityType = 'none' | 'tls' | 'reality';
export type AdminRole = 'super_admin' | 'reseller' | 'auditor';
export type NodeStatus = 'online' | 'degraded' | 'offline';
export type LogLevel = 'info' | 'warning' | 'error';
export type LogSource = 'panel' | 'core' | 'node';

export interface RealitySettings {
  dest: string;
  serverNames: string[];
  privateKey: string;
  publicKey: string;
  shortIds: string[];
  fingerprint: 'chrome' | 'firefox' | 'safari' | 'ios' | 'edge' | 'random';
  spiderX?: string;
}

export interface TlsSettings {
  serverName: string;
  alpn: string[];
  certFile: string;
  keyFile: string;
  fingerprint: 'chrome' | 'firefox' | 'safari' | 'ios' | 'edge' | 'random';
}

export interface StreamSettings {
  wsPath?: string;
  wsHost?: string;
  grpcServiceName?: string;
  xhttpPath?: string;
  xhttpMode?: 'auto' | 'packet-up' | 'stream-up' | 'stream-one';
  ssMethod?: string;
  ssServerPassword?: string;
  reality?: RealitySettings;
  tls?: TlsSettings;
}

export interface InboundClient {
  id: string;
  inboundId: string;
  email: string;
  uuid: string;
  password: string;
  subId: string;
  flow: string;
  totalGB: number; // 0 = unlimited
  upBytes: number;
  downBytes: number;
  expiryTime: number; // epoch ms, 0 = unlimited
  limitIp: number; // 0 = unlimited
  resetDays: number; // 0 = no auto reset
  enabled: boolean;
  disabledReason?: 'quota' | 'expired' | 'manual' | 'reseller_quota';
  note?: string;
  createdBy: string;
  createdAt: number;
  lastActiveAt: number;
  alert80Sent?: boolean;
  alert100Sent?: boolean;
  alertExpirySent?: boolean;
}

export interface Inbound {
  id: string;
  tag: string;
  remark: string;
  protocol: ProtocolType;
  port: number;
  listen: string;
  address: string; // public host/IP advertised in share URIs
  network: NetworkType;
  security: SecurityType;
  streamSettings: StreamSettings;
  nodeId: string;
  sniffing: boolean;
  enabled: boolean;
  upBytes: number;
  downBytes: number;
  createdAt: number;
}

export interface NodeAgent {
  id: string;
  name: string;
  location: string;
  address: string;
  apiPort: number;
  protocol: 'grpc' | 'rest';
  wireguardTunnel: boolean;
  tlsPinned: boolean;
  certFingerprint: string;
  coreType: CoreType;
  coreVersion: string;
  status: NodeStatus;
  cpuPct: number;
  ramPct: number;
  diskPct: number;
  uptimeSec: number;
  rxRateBps: number;
  txRateBps: number;
  latencyMs: number;
  pendingEvents: number;
  lastSyncAt: number;
  enabled: boolean;
}

export interface TrafficPoint {
  timestamp: number;
  label: string;
  upBytes: number;
  downBytes: number;
  activeUsers: number;
}

export interface AuditLog {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  target: string;
  detail: string;
  level: LogLevel;
  source: LogSource;
}

export interface AdminAccountPublic {
  id: string;
  username: string;
  role: AdminRole;
  quotaGB: number;
  usedGB: number;
  maxUsers: number;
  currentUsers: number;
  enabled: boolean;
  twoFactorEnabled: boolean;
  createdAt: number;
}

export interface PanelSettings {
  coreType: CoreType;
  coreConfigRevision: number;
  lastReloadAt: number;
  subscriptionDomain: string;
  subscriptionTitle: string;
  profileUpdateInterval: number; // hours
  sslDomain: string;
  sslProvider: 'caddy' | 'nginx-acme';
  sslAutoRenew: boolean;
  sslStatus: 'active' | 'pending' | 'unconfigured';
  sslExpiresAt: number;
  telegramEnabled: boolean;
  telegramChatId: string;
  telegramBotTokenSet: boolean;
  alertAt80: boolean;
  alertAt100: boolean;
  alertExpiryDays: number;
  backupEnabled: boolean;
  backupIntervalHours: number;
  backupTarget: 'local' | 's3' | 'telegram';
  lastBackupAt: number;
  panelPort: number;
  ipAllowlist: string[];
  rateLimitPerMin: number;
  labTrafficSimulation: boolean;
  xrayApiPort: number;
  syncIntervalSec: number;
}

export interface BackupEntry {
  id: string;
  filename: string;
  createdAt: number;
  sizeBytes: number;
  reason: 'manual' | 'scheduled';
  encrypted: boolean;
  sha256: string;
  inboundsCount: number;
  clientsCount: number;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  path: string;
  message: string;
}

export interface AuthStatus {
  needsSetup: boolean;
  envConfigured: boolean;
  authenticated: boolean;
  user?: AdminAccountPublic;
}

export interface PublicSubSummary {
  subId: string;
  email: string;
  enabled: boolean;
  disabledReason?: string;
  upBytes: number;
  downBytes: number;
  totalBytes: number;
  remainingBytes: number;
  usagePercent: number;
  expiryTime: number;
  remainingDays: number | null;
  limitIp: number;
  subscriptionUrl: string;
  links: Array<{
    inboundRemark: string;
    protocol: ProtocolType;
    security: SecurityType;
    network: NetworkType;
    uri: string;
  }>;
  updatedAt: number;
}

export interface DashboardSnapshot {
  overview: {
    totalClients: number;
    activeClients: number;
    warningClients: number;
    disabledClients: number;
    totalInbounds: number;
    activeInbounds: number;
    totalNodes: number;
    onlineNodes: number;
    totalUpBytes: number;
    totalDownBytes: number;
    coreType: CoreType;
    coreConfigRevision: number;
    lastReloadAt: number;
    labTrafficSimulation: boolean;
  };
  inbounds: Inbound[];
  clients: InboundClient[];
  nodes: NodeAgent[];
  trafficSeries: TrafficPoint[];
  logs: AuditLog[];
  settings: PanelSettings;
  backups: BackupEntry[];
  admins: AdminAccountPublic[];
  currentUser: AdminAccountPublic;
}
