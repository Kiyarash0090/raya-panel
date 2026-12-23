import { useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Shield, Trash2, X } from 'lucide-react';
import type { CoreType, NodeAgent } from '../types';
import { api } from '../lib/api';
import { formatRate, formatRelativeTime, formatUptime } from '../lib/format';

interface NodesViewProps {
  nodes: NodeAgent[];
  canManage: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function NodesView({ nodes, canManage, onRefresh, onNotify }: NodesViewProps) {
  const [showAdd, setShowAdd] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [address, setAddress] = useState('');
  const [apiPort, setApiPort] = useState('');
  const [protocol, setProtocol] = useState<'grpc' | 'rest'>('grpc');
  const [coreType, setCoreType] = useState<CoreType>('xray');
  const [wireguardTunnel, setWireguardTunnel] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.createNode({
        name: name.trim(),
        location: location.trim(),
        address: address.trim(),
        apiPort: Number(apiPort),
        protocol,
        coreType,
        wireguardTunnel,
      });
      setShowAdd(false);
      setName('');
      setLocation('');
      setAddress('');
      setApiPort('');
      setWireguardTunnel(false);
      onNotify('نود جدید با اثر انگشت TLS Pin به ناوگان اضافه شد.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در افزودن نود', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSync = async (node: NodeAgent) => {
    setSyncingId(node.id);
    try {
      await api.syncNode(node.id);
      onNotify(`نود «${node.name}» همگام‌سازی و تایید سلامت شد.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در همگام‌سازی', 'error');
    } finally {
      setSyncingId(null);
    }
  };

  const handleDelete = async (node: NodeAgent) => {
    if (!confirm(`نود «${node.name}» از ناوگان خارج شود؟`)) return;
    try {
      await api.deleteNode(node.id);
      onNotify(`نود «${node.name}» حذف شد.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در حذف نود', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            ناوگان نودها (Multi-Node)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            اتصال امن سرور مرکزی به ایجنت نودها از طریق gRPC/REST روی TLS با Certificate Pinning
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>افزودن نود VPS</span>
          </button>
        )}
      </div>

      {nodes.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-16 px-6 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            هیچ نودی ثبت نشده است.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            برای مدیریت چندنودی، اولین VPS خود را اضافه کنید.
          </p>
        </div>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
        {nodes.map((node) => {
          const statusLabel =
            node.status === 'online'
              ? 'آنلاین'
              : node.status === 'degraded'
              ? 'تاخیر همگام‌سازی'
              : 'آفلاین';
          const statusColor =
            node.status === 'online'
              ? 'text-emerald-600 dark:text-emerald-400'
              : node.status === 'degraded'
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-red-600 dark:text-red-400';

          return (
            <div
              key={node.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {node.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate" dir="ltr">
                      {node.address}:{node.apiPort}
                    </p>
                  </div>
                  <span className={`text-xs font-medium whitespace-nowrap shrink-0 ${statusColor}`}>
                    {statusLabel}
                  </span>
                </div>

                <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                  {node.coreType} {node.coreVersion} · {node.protocol.toUpperCase()}
                  {node.wireguardTunnel ? ' · WireGuard' : ''}
                  {node.tlsPinned ? ' · TLS Pin' : ''}
                </p>

                <div className="mt-4 space-y-2.5">
                  {[
                    { label: 'پردازنده (CPU)', value: node.cpuPct },
                    { label: 'حافظه (RAM)', value: node.ramPct },
                    { label: 'فضای دیسک', value: node.diskPct },
                  ].map((m) => (
                    <div key={m.label}>
                      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-1">
                        <span>{m.label}</span>
                        <span className="font-mono tabular-nums" dir="ltr">
                          {m.value}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            m.value > 75
                              ? 'bg-red-500'
                              : m.value > 55
                              ? 'bg-amber-500'
                              : 'bg-blue-600'
                          }`}
                          style={{ width: `${m.value}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="flex items-center justify-between">
                    <span>پهنای باند لحظه‌ای</span>
                    <span className="font-mono tabular-nums" dir="ltr">
                      ↓ {formatRate(node.rxRateBps)} · ↑ {formatRate(node.txRateBps)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>زمان فعالیت</span>
                    <span>{formatUptime(node.uptimeSec)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>آخرین همگام‌سازی / صف</span>
                    <span className="tabular-nums">
                      {formatRelativeTime(node.lastSyncAt)} · {node.pendingEvents} رویداد
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1 text-[10px] font-mono text-slate-400 truncate" dir="ltr">
                    <Shield className="w-3 h-3 shrink-0" />
                    <span className="truncate">{node.certFingerprint}</span>
                  </div>
                </div>
              </div>

              {canManage && (
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleSync(node)}
                    disabled={syncingId === node.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingId === node.id ? 'animate-spin' : ''}`} />
                    <span>همگام‌سازی و تست سلامت</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(node)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                    title="حذف نود"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                اتصال نود جدید
              </h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdd} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    نام نود
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder=""
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    موقعیت
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    آدرس یا دامنه VPS
                  </label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder=""
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    پورت Agent
                  </label>
                  <input
                    type="number"
                    required
                    dir="ltr"
                    min={1}
                    max={65535}
                    value={apiPort}
                    onChange={(e) => setApiPort(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    پروتکل ارتباطی
                  </label>
                  <select
                    value={protocol}
                    onChange={(e) => setProtocol(e.target.value as 'grpc' | 'rest')}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="grpc">gRPC + mTLS</option>
                    <option value="rest">REST + TLS</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    هسته نصب‌شده روی نود
                  </label>
                  <select
                    value={coreType}
                    onChange={(e) => setCoreType(e.target.value as CoreType)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="xray">Xray-core</option>
                    <option value="sing-box">sing-box</option>
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wireguardTunnel}
                  onChange={(e) => setWireguardTunnel(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                <span>تونل مدیریت از طریق WireGuard برقرار شود</span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'در حال ثبت...' : 'افزودن نود'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
