import { useMemo, useState, type FormEvent } from 'react';
import {
  CalendarPlus,
  Plus,
  Power,
  QrCode,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Inbound, InboundClient } from '../types';
import { api } from '../lib/api';
import {
  formatBytes,
  formatRemainingDays,
  getClientStatus,
} from '../lib/format';
import { SubPortalModal } from './SubPortalModal';

interface ClientsViewProps {
  clients: InboundClient[];
  inbounds: Inbound[];
  alertExpiryDays: number;
  initialInboundFilter: string;
  openCreateInitially: boolean;
  canMutate: boolean;
  onClearCreateFlag: () => void;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function ClientsView({
  clients,
  inbounds,
  alertExpiryDays,
  initialInboundFilter,
  openCreateInitially,
  canMutate,
  onClearCreateFlag,
  onRefresh,
  onNotify,
}: ClientsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'warning' | 'disabled'>('all');
  const [inboundFilter, setInboundFilter] = useState(initialInboundFilter || 'all');
  const [showCreate, setShowCreate] = useState(openCreateInitially);
  const [activeSubId, setActiveSubId] = useState<string | null>(null);

  // Create form state
  const [email, setEmail] = useState('');
  const [inboundId, setInboundId] = useState(inbounds[0]?.id || '');
  const [totalGB, setTotalGB] = useState('50');
  const [expiryDays, setExpiryDays] = useState('30');
  const [limitIp, setLimitIp] = useState('2');
  const [resetDays, setResetDays] = useState('30');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    return clients.filter((c) => {
      if (inboundFilter !== 'all' && c.inboundId !== inboundFilter) return false;
      const st = getClientStatus(c, alertExpiryDays);
      if (statusFilter !== 'all' && st.key !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          c.email.toLowerCase().includes(q) ||
          c.uuid.toLowerCase().includes(q) ||
          (c.note || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [clients, inboundFilter, statusFilter, search, alertExpiryDays]);

  const handleCloseCreate = () => {
    setShowCreate(false);
    onClearCreateFlag();
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await api.createClient({
        inboundId: inboundId || inbounds[0]?.id,
        email: email.trim(),
        totalGB: Number(totalGB) || 0,
        expiryDays: Number(expiryDays) || 0,
        limitIp: Number(limitIp) || 0,
        resetDays: Number(resetDays) || 0,
        note: note.trim(),
      });
      setEmail('');
      setNote('');
      handleCloseCreate();
      onNotify(`کاربر «${created.email}» ایجاد شد.`);
      onRefresh();
      setActiveSubId(created.subId);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در ساخت کاربر', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (
    client: InboundClient,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    try {
      await api.updateClient(client.id, payload);
      onNotify(successMsg);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'عملیات ناموفق بود', 'error');
    }
  };

  const handleDelete = async (client: InboundClient) => {
    if (!confirm(`کاربر «${client.email}» به‌طور دائم حذف شود؟`)) return;
    try {
      await api.deleteClient(client.id);
      onNotify(`کاربر «${client.email}» حذف شد.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در حذف کاربر', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            مدیریت کاربران و اشتراک‌ها
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {filtered.length} کاربر نمایش داده می‌شود · قطع خودکار با اتمام حجم یا تاریخ انقضا فعال است
          </p>
        </div>
        {canMutate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ساخت کاربر جدید</span>
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو بر اساس نام کاربری، UUID یا یادداشت..."
            className="w-full pr-9 pl-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
          />
        </div>

        <select
          value={inboundFilter}
          onChange={(e) => setInboundFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
        >
          <option value="all">همه ورودی‌ها</option>
          {inbounds.map((ib) => (
            <option key={ib.id} value={ib.id}>
              {ib.remark}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          {[
            { id: 'all', label: 'همه' },
            { id: 'active', label: 'فعال' },
            { id: 'warning', label: 'هشدار' },
            { id: 'disabled', label: 'قطع‌شده' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id as typeof statusFilter)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
            هیچ کاربری با فیلتر فعلی مطابقت ندارد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-right">
                  <th className="font-medium py-3 px-5 whitespace-nowrap">کاربر</th>
                  <th className="font-medium py-3 px-4 whitespace-nowrap">ورودی</th>
                  <th className="font-medium py-3 px-4 whitespace-nowrap">مصرف / سقف حجم</th>
                  <th className="font-medium py-3 px-4 whitespace-nowrap">انقضا</th>
                  <th className="font-medium py-3 px-4 whitespace-nowrap">وضعیت</th>
                  <th className="font-medium py-3 px-5 whitespace-nowrap text-left">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                {filtered.map((client) => {
                  const inbound = inbounds.find((i) => i.id === client.inboundId);
                  const usedBytes = client.upBytes + client.downBytes;
                  const totalBytes = client.totalGB * 1024 * 1024 * 1024;
                  const pct = totalBytes > 0 ? Math.min(100, (usedBytes / totalBytes) * 100) : 0;
                  const st = getClientStatus(client, alertExpiryDays);
                  const statusColor =
                    st.key === 'active'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : st.key === 'warning'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400';

                  return (
                    <tr key={client.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="text-sm font-medium font-mono text-slate-900 dark:text-slate-100" dir="ltr">
                          {client.email}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {client.limitIp > 0 ? `${client.limitIp} IP` : 'IP نامحدود'}
                          {client.note && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span>{client.note}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap" dir="ltr">
                        {inbound?.remark || '—'}
                      </td>
                      <td className="py-3.5 px-4 min-w-[180px]">
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300" dir="ltr">
                          <span>{formatBytes(usedBytes, 1)}</span>
                          <span className="text-slate-400">
                            {client.totalGB > 0 ? `${client.totalGB} GB` : '∞'}
                          </span>
                        </div>
                        {client.totalGB > 0 && (
                          <div className="mt-1.5 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                pct >= 100
                                  ? 'bg-red-500'
                                  : pct >= 80
                                  ? 'bg-amber-500'
                                  : 'bg-blue-600'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatRemainingDays(client.expiryTime)}
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${statusColor}`}>
                        {st.label}
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap text-left">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setActiveSubId(client.subId)}
                            title="QR و لینک اشتراک"
                            className="p-2 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
                          >
                            <QrCode className="w-4 h-4" />
                          </button>
                          {canMutate && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleAction(
                                    client,
                                    { enabled: !client.enabled },
                                    `وضعیت «${client.email}» تغییر کرد.`
                                  )
                                }
                                title={client.enabled ? 'قطع دسترسی' : 'فعال‌سازی'}
                                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Power className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleAction(
                                    client,
                                    { resetTraffic: true },
                                    `حجم «${client.email}» ریست و فعال شد.`
                                  )
                                }
                                title="ریست ترافیک"
                                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleAction(
                                    client,
                                    { addDays: 30, enabled: true },
                                    `۳۰ روز به اعتبار «${client.email}» اضافه شد.`
                                  )
                                }
                                title="تمدید ۳۰ روزه"
                                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <CalendarPlus className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(client)}
                                title="حذف کاربر"
                                className="p-2 rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Client Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                ساخت کاربر جدید
              </h3>
              <button
                type="button"
                onClick={handleCloseCreate}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  ورودی هدف (Inbound)
                </label>
                <select
                  value={inboundId}
                  onChange={(e) => setInboundId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {inbounds.map((ib) => (
                    <option key={ib.id} value={ib.id}>
                      {ib.remark} ({ib.protocol.toUpperCase()} :{ib.port})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  شناسه کاربر (Email / Username)
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="reza.ahmadi"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    محدودیت حجم (GB · صفر=نامحدود)
                  </label>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={totalGB}
                    onChange={(e) => setTotalGB(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    مدت اعتبار (روز · صفر=نامحدود)
                  </label>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={expiryDays}
                    onChange={(e) => setExpiryDays(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    محدودیت IP هم‌زمان
                  </label>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={limitIp}
                    onChange={(e) => setLimitIp(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    دوره ریست خودکار (روز)
                  </label>
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={resetDays}
                    onChange={(e) => setResetDays(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  یادداشت (اختیاری)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="مثلاً: سفارش شماره ۱۲۴"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleCloseCreate}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting || inbounds.length === 0}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'در حال ایجاد...' : 'ساخت کاربر و نمایش QR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeSubId && (
        <SubPortalModal
          subId={activeSubId}
          onClose={() => setActiveSubId(null)}
          onRotated={onRefresh}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
