import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  Users,
} from 'lucide-react';
import type { DashboardSnapshot } from '../types';
import { formatBytes, formatRate, formatRelativeTime } from '../lib/format';

interface OverviewViewProps {
  data: DashboardSnapshot;
  dark: boolean;
  polling: boolean;
  onPollTraffic: () => void;
  onOpenNewClient: () => void;
  onNavigate: (tab: string) => void;
}

export function OverviewView({
  data,
  dark,
  polling,
  onPollTraffic,
  onOpenNewClient,
  onNavigate,
}: OverviewViewProps) {
  const { overview, trafficSeries, nodes, logs } = data;
  const chartData = trafficSeries.map((pt) => ({
    label: pt.label,
    downloadGB: Number((pt.downBytes / (1024 * 1024 * 1024)).toFixed(2)),
    uploadGB: Number((pt.upBytes / (1024 * 1024 * 1024)).toFixed(2)),
    activeUsers: pt.activeUsers,
  }));

  const gridColor = dark ? '#1e293b' : '#e2e8f0';
  const tickColor = dark ? '#94a3b8' : '#64748b';
  const tooltipBg = dark ? '#0f172a' : '#ffffff';
  const tooltipBorder = dark ? '#334155' : '#e2e8f0';

  const canMutate = data.currentUser.role !== 'auditor';

  return (
    <div className="space-y-6">
      {/* Top 4-column flat KPI row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>کاربران فعال</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {overview.activeClients}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              / {overview.totalClients}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {overview.warningClients} هشدار مصرف
            <span className="mx-1.5" aria-hidden="true">·</span>
            {overview.disabledClients} قطع‌شده
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>مجموع ترافیک مصرفی</span>
            <Activity className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-3 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100" dir="ltr">
            {formatBytes(overview.totalUpBytes + overview.totalDownBytes, 1)}
          </div>
          <div className="mt-2 flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums" dir="ltr">
            <span className="inline-flex items-center gap-1">
              <ArrowDownLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              {formatBytes(overview.totalDownBytes, 1)}
            </span>
            <span className="inline-flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {formatBytes(overview.totalUpBytes, 1)}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>نودها و ورودی‌ها</span>
            <Server className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {overview.onlineNodes}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              / {overview.totalNodes} نود آنلاین
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {overview.activeInbounds} ورودی فعال از {overview.totalInbounds}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>هسته فعال</span>
            <ShieldAlert className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-3 text-xl font-bold font-mono text-slate-900 dark:text-slate-100" dir="ltr">
            {overview.coreType === 'xray' ? 'Xray-core' : 'sing-box'}
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            نسخه کانفیگ <span className="font-mono tabular-nums">#{overview.coreConfigRevision}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            ریلود {formatRelativeTime(overview.lastReloadAt)}
          </p>
        </div>
      </section>

      {/* Main Chart + Node Status */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                روند مصرف ترافیک (دانلود و آپلود)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                مقیاس به گیگابایت در هر بازه
                {overview.labTrafficSimulation ? ' · شبیه‌ساز آزمایشی ترافیک فعال است' : ' · حالت جمع‌آوری واقعی'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canMutate && (
                <>
                  <button
                    type="button"
                    onClick={onPollTraffic}
                    disabled={polling}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${polling ? 'animate-spin' : ''}`} />
                    <span>ثبت دلتای ترافیک</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenNewClient}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>کاربر جدید</span>
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="h-[270px] w-full flex items-center justify-center" dir="ltr">
            {chartData.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400" dir="rtl">
                هنوز داده ترافیکی ثبت نشده است.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="downGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="upGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    unit="G"
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: dark ? '#f1f5f9' : '#0f172a',
                    }}
                    formatter={(value, name) => [
                      `${value ?? 0} GB`,
                      name === 'downloadGB' ? 'دانلود' : 'آپلود',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="downloadGB"
                    stroke="#2563eb"
                    strokeWidth={2}
                    fill="url(#downGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="uploadGB"
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#upGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Fleet Snapshot */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              وضعیت نودها
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('nodes')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              مدیریت ناوگان
            </button>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 flex-1">
            {nodes.length === 0 ? (
              <div className="h-full min-h-[160px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                هیچ نودی ثبت نشده است.
              </div>
            ) : nodes.map((node) => {
              const statusLabel =
                node.status === 'online'
                  ? 'آنلاین'
                  : node.status === 'degraded'
                  ? 'تاخیر همگام‌سازی'
                  : 'آفلاین';
              const statusClass =
                node.status === 'online'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : node.status === 'degraded'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-red-600 dark:text-red-400';

              return (
                <div key={node.id} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {node.name}
                    </span>
                    <span className={`text-xs font-medium whitespace-nowrap shrink-0 ${statusClass}`}>
                      {statusLabel}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums" dir="ltr">
                    <span>
                      CPU {node.cpuPct}% · RAM {node.ramPct}%
                    </span>
                    <span>{node.latencyMs}ms</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        node.cpuPct > 75
                          ? 'bg-red-500'
                          : node.cpuPct > 55
                          ? 'bg-amber-500'
                          : 'bg-blue-600'
                      }`}
                      style={{ width: `${node.cpuPct}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums" dir="ltr">
                    <span>RX {formatRate(node.rxRateBps)}</span>
                    <span>TX {formatRate(node.txRateBps)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Recent Audit & Enforcement Events */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            آخرین رویدادها و اعمال محدودیت‌ها
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('logs')}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            مشاهده همه گزارش‌ها
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-right">
                <th className="font-medium py-3 px-5 whitespace-nowrap">رویداد</th>
                <th className="font-medium py-3 px-4 whitespace-nowrap">مقصد</th>
                <th className="font-medium py-3 px-4 whitespace-nowrap">منبع</th>
                <th className="font-medium py-3 px-4 whitespace-nowrap">شرح</th>
                <th className="font-medium py-3 px-5 whitespace-nowrap text-left">زمان</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    هنوز رویدادی ثبت نشده است.
                  </td>
                </tr>
              ) : logs.slice(0, 6).map((log) => {
                const levelText =
                  log.level === 'error'
                    ? 'text-red-600 dark:text-red-400'
                    : log.level === 'warning'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-slate-700 dark:text-slate-300';
                const sourceLabel =
                  log.source === 'core' ? 'هسته' : log.source === 'node' ? 'نود' : 'پنل';
                return (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className={`py-3 px-5 text-xs font-medium whitespace-nowrap ${levelText}`}>
                      {log.action}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap" dir="ltr">
                      {log.target}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {sourceLabel}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-md truncate">
                      {log.detail}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap text-left font-mono tabular-nums">
                      {formatRelativeTime(log.timestamp)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
