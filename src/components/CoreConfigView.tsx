import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
} from 'lucide-react';
import type { CoreType, ValidationIssue } from '../types';
import { api } from '../lib/api';
import { copyText } from '../lib/format';

interface CoreConfigViewProps {
  defaultCore: CoreType;
  canManage: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function CoreConfigView({
  defaultCore,
  canManage,
  onRefresh,
  onNotify,
}: CoreConfigViewProps) {
  const [format, setFormat] = useState<CoreType>(defaultCore);
  const [jsonText, setJsonText] = useState('');
  const [revision, setRevision] = useState(0);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloading, setReloading] = useState(false);
  const [copied, setCopied] = useState(false);

  const loadConfig = async (target: CoreType) => {
    setLoading(true);
    try {
      const res = await api.coreConfig(target);
      setJsonText(JSON.stringify(res.config, null, 2));
      setRevision(res.revision);
      setIssues(res.issues);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در تولید کانفیگ', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig(format);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format]);

  const handleCopy = async () => {
    const ok = await copyText(jsonText);
    if (ok) {
      setCopied(true);
      onNotify('کانفیگ JSON کپی شد.');
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${format}-config-rev${revision}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleReload = async () => {
    setReloading(true);
    try {
      const res = await api.reloadCore();
      setRevision(res.revision);
      setIssues(res.issues);
      onNotify(`کانفیگ اعتبارسنجی و روی هسته (rev #${res.revision}) اعمال شد.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'اعتبارسنجی یا ریلود ناموفق بود', 'error');
    } finally {
      setReloading(false);
    }
  };

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            موتور کانفیگ‌ساز و اعتبارسنجی هسته
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            تبدیل رکوردهای دیتابیس به JSON معتبر Xray-core یا sing-box با بررسی تداخل پورت و کلیدها پیش از ریلود
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            {(['xray', 'sing-box'] as CoreType[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFormat(c)}
                className={`px-3 py-1 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                  format === c
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {c === 'xray' ? 'Xray-core' : 'sing-box'}
              </button>
            ))}
          </div>

          {canManage && (
            <button
              type="button"
              onClick={handleReload}
              disabled={reloading || errorCount > 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
              <span>اعتبارسنجی و ریلود بدون قطعی</span>
            </button>
          )}
        </div>
      </div>

      {/* Validation summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            {errorCount === 0 ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
            )}
            <span className="text-slate-900 dark:text-slate-100">
              {errorCount === 0
                ? 'ساختار کانفیگ معتبر و آماده اعمال است'
                : `${errorCount} خطای بحرانی مانع اعمال کانفیگ می‌شود`}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Revision #{revision}
            <span className="mx-1.5" aria-hidden="true">·</span>
            {errorCount} خطا
            <span className="mx-1.5" aria-hidden="true">·</span>
            {warningCount} هشدار
          </div>
        </div>

        {issues.length > 0 && (
          <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {issues.map((issue, idx) => (
              <li key={idx} className="py-2.5 flex items-center justify-between gap-3">
                <span
                  className={
                    issue.severity === 'error'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }
                >
                  {issue.message}
                </span>
                <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap" dir="ltr">
                  {issue.path}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* JSON Output */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 dark:border-slate-800">
          <span className="text-xs font-mono text-slate-600 dark:text-slate-300" dir="ltr">
            {format === 'xray' ? '/usr/local/etc/xray/config.json' : '/etc/sing-box/config.json'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'کپی شد' : 'کپی'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>دانلود JSON</span>
            </button>
          </div>
        </div>
        <pre
          dir="ltr"
          className="p-5 text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 overflow-auto max-h-[540px]"
        >
          {loading ? 'در حال کامپایل کانفیگ...' : jsonText}
        </pre>
      </div>
    </div>
  );
}
