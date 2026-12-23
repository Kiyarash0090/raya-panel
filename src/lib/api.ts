import type {
  AdminAccountPublic,
  AuthStatus,
  BackupEntry,
  CoreType,
  DashboardSnapshot,
  Inbound,
  InboundClient,
  NodeAgent,
  PanelSettings,
  PublicSubSummary,
  ValidationIssue,
} from '../types';

// Keep auth token strictly in JS/React memory (never localStorage/sessionStorage).
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;
  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(path, { ...init, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    throw new ApiError(
      data?.error || `خطای ارتباط با سرور (${res.status})`,
      res.status,
      data || undefined
    );
  }
  return data as T;
}

export const api = {
  authStatus: () => request<AuthStatus>('/api/auth/status'),
  setupAdmin: (username: string, password: string) =>
    request<{ token: string; user: AdminAccountPublic }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  login: (username: string, password: string, otpCode?: string) =>
    request<{ token: string; user: AdminAccountPublic }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, otpCode }),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  prepare2FA: () => request<{ secret: string; otpAuthUri: string }>('/api/auth/2fa/prepare', { method: 'POST' }),
  enable2FA: (secret: string, code: string) =>
    request<{ ok: boolean; user: AdminAccountPublic }>('/api/auth/2fa/enable', {
      method: 'POST',
      body: JSON.stringify({ secret, code }),
    }),
  disable2FA: () => request<{ ok: boolean; user: AdminAccountPublic }>('/api/auth/2fa/disable', { method: 'POST' }),

  dashboard: () => request<DashboardSnapshot>('/api/dashboard'),
  pollTraffic: () =>
    request<{ changed: boolean; disabledNow: string[]; warningsNow: string[]; snapshot: DashboardSnapshot }>(
      '/api/traffic/poll',
      { method: 'POST' }
    ),

  generateRealityKeys: () =>
    request<{ privateKey: string; publicKey: string; shortIds: string[] }>('/api/tools/reality-keys', {
      method: 'POST',
    }),
  generateUuid: () =>
    request<{ uuid: string; password: string; shortIds: string[] }>('/api/tools/uuid', { method: 'POST' }),

  createInbound: (payload: Record<string, unknown>) =>
    request<Inbound>('/api/inbounds', { method: 'POST', body: JSON.stringify(payload) }),
  updateInbound: (id: string, payload: Record<string, unknown>) =>
    request<Inbound>(`/api/inbounds/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteInbound: (id: string) =>
    request<{ ok: boolean }>(`/api/inbounds/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  createClient: (payload: Record<string, unknown>) =>
    request<InboundClient>('/api/clients', { method: 'POST', body: JSON.stringify(payload) }),
  updateClient: (id: string, payload: Record<string, unknown>) =>
    request<InboundClient>(`/api/clients/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteClient: (id: string) =>
    request<{ ok: boolean }>(`/api/clients/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  createNode: (payload: Record<string, unknown>) =>
    request<NodeAgent>('/api/nodes', { method: 'POST', body: JSON.stringify(payload) }),
  syncNode: (id: string) =>
    request<NodeAgent>(`/api/nodes/${encodeURIComponent(id)}/sync`, { method: 'POST' }),
  updateNode: (id: string, payload: Record<string, unknown>) =>
    request<NodeAgent>(`/api/nodes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteNode: (id: string) =>
    request<{ ok: boolean }>(`/api/nodes/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  coreConfig: (format: CoreType) =>
    request<{ format: CoreType; revision: number; config: Record<string, unknown>; issues: ValidationIssue[] }>(
      `/api/core/config?format=${encodeURIComponent(format)}`
    ),
  reloadCore: () =>
    request<{ ok: boolean; revision: number; lastReloadAt: number; issues: ValidationIssue[] }>(
      '/api/core/reload',
      { method: 'POST' }
    ),

  updateSettings: (payload: Partial<PanelSettings>) =>
    request<PanelSettings>('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) }),

  createBackup: (passphrase?: string) =>
    request<BackupEntry>('/api/backups', { method: 'POST', body: JSON.stringify({ passphrase }) }),
  downloadBackup: async (id: string, filename: string) => {
    const res = await fetch(`/api/backups/${encodeURIComponent(id)}/download`, {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
    });
    if (!res.ok) throw new ApiError('دریافت فایل پشتیبان ناموفق بود.', res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  importClients: (payload: string, inboundId: string) =>
    request<{ imported: number; skipped: string[] }>('/api/import', {
      method: 'POST',
      body: JSON.stringify({ payload, inboundId }),
    }),

  createAdmin: (payload: { username: string; password: string; role: string; quotaGB: number; maxUsers: number }) =>
    request<AdminAccountPublic>('/api/admins', { method: 'POST', body: JSON.stringify(payload) }),
  deleteAdmin: (id: string) =>
    request<{ ok: boolean }>(`/api/admins/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  publicSubSummary: (subId: string) =>
    request<PublicSubSummary>(`/api/public/sub/${encodeURIComponent(subId)}`),
  rotatePublicSub: (subId: string) =>
    request<PublicSubSummary>(`/api/public/sub/${encodeURIComponent(subId)}/rotate`, { method: 'POST' }),
};
