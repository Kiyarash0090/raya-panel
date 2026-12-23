import { useState, type FormEvent } from 'react';
import { Archive, Download, Lock, Upload } from 'lucide-react';
import type { AuditLog, BackupEntry, Inbound } from '../types';
import { api } from '../lib/api';
import { formatBytes, formatDateFa } from '../lib/format';

interface LogsBackupsViewProps {
  logs: AuditLog[];
  backups: BackupEntry[];
  inbounds: Inbound[];
  canManage: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function LogsBackupsView({
  logs,
  backups,
  inbounds,
  canManage,
  onRefresh,
  onNotify,
}: LogsBackupsViewProps) {
  const [tab, setTab] = useState<'logs' | 'backups' | 'import'>('logs');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'panel' | 'core' | 'node'>('all');
  const [passphrase, setPassphrase] = useState('');
  const [creatingBackup, setCreatingBackup] = useState(false);

  const [importPayload, setImportPayload] = useState('');
  const [importInboundId, setImportInboundId] = useState(inbounds[0]?.id || '');
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<{ imported: number; skipped: string[] } | null>(null);

  const filteredLogs = logs.filter((l) => sourceFilter === 'all' || l.source === sourceFilter);

  const handleCreateBackup = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingBackup(true);
    try {
      const bkp = await api.createBackup(passphrase.trim() || undefined);
      setPassphrase('');
      onNotify(
        bkp.encrypted
          ? 'نسخه پشتیبان رمزنگاری‌شده (AES-256-GCM) ذخیره شد.'
          : 'نسخه پشتیبان JSON ذخیره شد.'
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در تهیه بکاپ', 'error');
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDownload = async (bkp: BackupEntry) => {
    try {
      await api.downloadBackup(bkp.id, bkp.filename);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در دانلود بکاپ', 'error');
    }
  };

  const handleImport = async (e: FormEvent) => {
    e.preventDefault();
    setImporting(true);
    setImportSummary(null);
    try {
      const res = await api.importClients(importPayload, importInboundId || inbounds[0]?.id);
      setImportSummary(res);
      setImportPayload('');
      onNotify(`${res.imported} کاربر با موفقیت وارد شد.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در واردسازی', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            گزارش‌ها، بکاپ رمزنگاری‌شده و مهاجرت
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            تفکیک لاگ پنل، هسته و نودها · تهیه بکاپ با AES-256-GCM و چک‌سام SHA-256
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
          {[
            { id: 'logs', label: 'گزارش رویدادها' },
            { id: 'backups', label: 'بکاپ و بازیابی' },
            { id: 'import', label: 'مهاجرت و ایمپورت' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'logs' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1 p-1 w-fit bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            {[
              { id: 'all', label: 'همه منابع' },
              { id: 'panel', label: 'پنل' },
              { id: 'core', label: 'هسته' },
              { id: 'node', label: 'نودها' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSourceFilter(s.id as typeof sourceFilter)}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  sourceFilter === s.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-right">
                    <th className="font-medium py-3 px-5 whitespace-nowrap">عملیات</th>
                    <th className="font-medium py-3 px-4 whitespace-nowrap">مجری</th>
                    <th className="font-medium py-3 px-4 whitespace-nowrap">هدف</th>
                    <th className="font-medium py-3 px-4 whitespace-nowrap">منبع</th>
                    <th className="font-medium py-3 px-4 whitespace-nowrap">جزئیات</th>
                    <th className="font-medium py-3 px-5 whitespace-nowrap text-left">زمان</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                        هیچ گزارشی ثبت نشده است.
                      </td>
                    </tr>
                  ) : filteredLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td
                        className={`py-3 px-5 text-xs font-medium whitespace-nowrap ${
                          l.level === 'error'
                            ? 'text-red-600 dark:text-red-400'
                            : l.level === 'warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {l.action}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap" dir="ltr">
                        {l.actor}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap" dir="ltr">
                        {l.target}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {l.source === 'core' ? 'هسته' : l.source === 'node' ? 'نود' : 'پنل'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-sm">
                        {l.detail}
                      </td>
                      <td className="py-3 px-5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap text-left">
                        {formatDateFa(l.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'backups' && (
        <div className="space-y-5">
          {canManage && (
            <form
              onSubmit={handleCreateBackup}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-end gap-4"
            >
              <div className="flex-1 min-w-[240px]">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  عبارت عبور رمزنگاری AES-256-GCM (اختیاری)
                </label>
                <div className="relative">
                  <input
                    type="password"
                    dir="ltr"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="برای بکاپ رمزنگاری‌شده حداقل ۴ کاراکتر وارد کنید"
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>
              <button
                type="submit"
                disabled={creatingBackup}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Archive className="w-4 h-4" />
                <span>{creatingBackup ? 'در حال ثبت...' : 'تهیه بکاپ جدید'}</span>
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {backups.length === 0 ? (
              <div className="py-12 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
                هنوز نسخه پشتیبانی تهیه نشده است.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-right">
                      <th className="font-medium py-3 px-5">نام فایل</th>
                      <th className="font-medium py-3 px-4">محتوا</th>
                      <th className="font-medium py-3 px-4">حجم</th>
                      <th className="font-medium py-3 px-4">امنیت / SHA-256</th>
                      <th className="font-medium py-3 px-5 text-left">دانلود</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                    {backups.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 px-5 text-xs font-mono text-slate-900 dark:text-slate-100" dir="ltr">
                          {b.filename}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {b.inboundsCount} ورودی · {b.clientsCount} کاربر
                        </td>
                        <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300" dir="ltr">
                          {formatBytes(b.sizeBytes, 1)}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
                          <span>{b.encrypted ? 'رمزنگاری‌شده' : 'ساده'}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-mono text-[11px]" dir="ltr">
                            {b.sha256.slice(0, 12)}…
                          </span>
                        </td>
                        <td className="py-3 px-5 text-left">
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => handleDownload(b)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>دریافت</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'import' && (
        <form
          onSubmit={handleImport}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                واردسازی گروهی کاربران (Migration)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                پشتیبانی از لینک‌های <span className="font-mono">vless://</span>، <span className="font-mono">vmess://</span>، <span className="font-mono">trojan://</span> یا آرایه JSON
              </p>
            </div>
            <select
              value={importInboundId}
              onChange={(e) => setImportInboundId(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {inbounds.map((ib) => (
                <option key={ib.id} value={ib.id}>
                  ورودی مقصد: {ib.remark}
                </option>
              ))}
            </select>
          </div>

          <textarea
            dir="ltr"
            rows={7}
            required
            value={importPayload}
            onChange={(e) => setImportPayload(e.target.value)}
            placeholder=""
            className="w-full p-3.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />

          {importSummary && (
            <div className="text-xs text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800/70 rounded-lg px-4 py-3">
              {importSummary.imported} کاربر جدید وارد شد و {importSummary.skipped.length} مورد تکراری یا نامعتبر رد شد.
            </div>
          )}

          {canManage && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={importing}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>{importing ? 'در حال واردسازی...' : 'اجرای ایمپورت'}</span>
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
