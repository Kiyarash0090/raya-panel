export function formatBytes(bytes: number, decimals = 2): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : decimals)} ${units[i]}`;
}

export function formatRate(bytesPerSec: number): string {
  return `${formatBytes(bytesPerSec, 1)}/s`;
}

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days} روز و ${hours} ساعت`;
  if (hours > 0) return `${hours} ساعت و ${mins} دقیقه`;
  return `${mins} دقیقه`;
}

export function formatRelativeTime(timestamp: number): string {
  if (!timestamp) return 'هرگز';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'همین الان';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} دقیقه پیش`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} ساعت پیش`;
  return `${Math.floor(diffSec / 86400)} روز پیش`;
}

export function formatRemainingDays(expiryTime: number): string {
  if (!expiryTime || expiryTime === 0) return 'نامحدود';
  const diff = expiryTime - Date.now();
  if (diff <= 0) return 'منقضی شده';
  const days = Math.ceil(diff / 86_400_000);
  return `${days} روز`;
}

export function formatDateFa(timestamp: number): string {
  if (!timestamp) return '—';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

export function getClientStatus(client: {
  enabled: boolean;
  disabledReason?: string;
  totalGB: number;
  upBytes: number;
  downBytes: number;
  expiryTime: number;
}, alertExpiryDays = 3): { key: 'active' | 'warning' | 'disabled'; label: string } {
  if (!client.enabled) {
    if (client.disabledReason === 'quota') return { key: 'disabled', label: 'اتمام حجم' };
    if (client.disabledReason === 'expired') return { key: 'disabled', label: 'منقضی شده' };
    return { key: 'disabled', label: 'غیرفعال' };
  }
  const usedBytes = client.upBytes + client.downBytes;
  const totalBytes = client.totalGB * 1024 * 1024 * 1024;
  const pct = totalBytes > 0 ? (usedBytes / totalBytes) * 100 : 0;
  const daysLeft = client.expiryTime > 0 ? (client.expiryTime - Date.now()) / 86_400_000 : Infinity;
  if (pct >= 80) return { key: 'warning', label: 'نزدیک اتمام حجم' };
  if (daysLeft <= alertExpiryDays) return { key: 'warning', label: 'نزدیک انقضا' };
  return { key: 'active', label: 'فعال' };
}

export function getRoleLabel(role: string): string {
  switch (role) {
    case 'super_admin':
      return 'ادمین کل';
    case 'reseller':
      return 'ریسلر (فروشنده)';
    case 'auditor':
      return 'حسابداری / ناظر';
    default:
      return role;
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  }
}
