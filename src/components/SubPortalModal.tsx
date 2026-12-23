import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, RefreshCw, X } from 'lucide-react';
import type { PublicSubSummary } from '../types';
import { api } from '../lib/api';
import { copyText, formatBytes, formatRemainingDays } from '../lib/format';

interface SubPortalModalProps {
  subId: string;
  onClose: () => void;
  onRotated: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SubPortalModal({ subId, onClose, onRotated, onNotify }: SubPortalModalProps) {
  const [summary, setSummary] = useState<PublicSubSummary | null>(null);
  const [activeTab, setActiveTab] = useState<'sub' | 'link' | 'portal'>('sub');
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [rotating, setRotating] = useState(false);

  const load = async (targetSubId: string) => {
    setLoading(true);
    try {
      const data = await api.publicSubSummary(targetSubId);
      setSummary(data);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در بارگذاری اطلاعات اشتراک', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(subId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subId]);

  useEffect(() => {
    if (!summary) return;
    const qrTarget =
      activeTab === 'link' && summary.links[0]?.uri
        ? summary.links[0].uri
        : summary.subscriptionUrl;

    QRCode.toDataURL(qrTarget, {
      width: 220,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [summary, activeTab]);

  const handleCopy = async (key: string, value: string) => {
    const ok = await copyText(value);
    if (ok) {
      setCopiedKey(key);
      onNotify('در حافظه کپی شد.');
      setTimeout(() => setCopiedKey(null), 1800);
    }
  };

  const handleRotate = async () => {
    if (!summary) return;
    if (!confirm('لینک اشتراک قبلی بلافاصله باطل می‌شود. ادامه می‌دهید؟')) return;
    setRotating(true);
    try {
      const updated = await api.rotatePublicSub(summary.subId);
      setSummary(updated);
      onRotated();
      onNotify('توکن لینک اشتراک با موفقیت تغییر کرد.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در تغییر لینک', 'error');
    } finally {
      setRotating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              اشتراک و کد QR کاربر
            </h3>
            {summary && (
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5" dir="ltr">
                {summary.email}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="mt-4 flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('sub')}
            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'sub'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            لینک اشتراک (Sub)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('link')}
            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'link'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            لینک تک‌کاربره
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('portal')}
            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'portal'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            پیش‌نمایش پورتال کاربر
          </button>
        </div>

        {loading || !summary ? (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            در حال آماده‌سازی لینک و کد QR...
          </div>
        ) : activeTab === 'portal' ? (
          <div className="mt-5 space-y-5">
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">حجم باقی‌مانده</div>
                <div className="mt-1.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100" dir="ltr">
                  {summary.totalBytes > 0 ? formatBytes(summary.remainingBytes, 1) : 'نامحدود'}
                </div>
              </div>
              <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">اعتبار زمانی</div>
                <div className="mt-1.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                  {formatRemainingDays(summary.expiryTime)}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-1.5">
                <span>
                  وضعیت:{' '}
                  <strong className={summary.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                    {summary.enabled ? 'فعال' : 'غیرفعال'}
                  </strong>
                </span>
                <span className="font-mono tabular-nums" dir="ltr">
                  {summary.usagePercent}%
                </span>
              </div>
              <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    summary.usagePercent >= 100
                      ? 'bg-red-500'
                      : summary.usagePercent >= 80
                      ? 'bg-amber-500'
                      : 'bg-blue-600'
                  }`}
                  style={{ width: `${Math.min(100, summary.usagePercent)}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                سقف هم‌زمان IP: {summary.limitIp > 0 ? `${summary.limitIp} دستگاه` : 'نامحدود'}
                <span className="mx-1.5" aria-hidden="true">·</span>
                مصرف کل:{' '}
                <span className="font-mono tabular-nums" dir="ltr">
                  {formatBytes(summary.upBytes + summary.downBytes, 1)}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleRotate}
                disabled={rotating}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} />
                <span>بازنشانی لینک اشتراک</span>
              </button>
              <a
                href={`/sub/${encodeURIComponent(summary.subId)}?format=json`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>خروجی JSON اشتراک</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="flex flex-col items-center">
              {qrUrl && (
                <div className="bg-white p-3 rounded-xl border border-slate-200">
                  <img src={qrUrl} alt="Subscription QR Code" className="w-[200px] h-[200px]" />
                </div>
              )}
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400 text-center">
                سازگار با v2rayNG · Streisand · Shadowrocket · Hiddify · Nekoray
              </p>
            </div>

            {activeTab === 'sub' ? (
              <div className="space-y-3">
                {[
                  { key: 'b64', label: 'لینک استاندارد Base64', url: summary.subscriptionUrl },
                  { key: 'clash', label: 'پروفایل Clash Meta (YAML)', url: `${summary.subscriptionUrl}?format=clash` },
                  { key: 'raw', label: 'فهرست خام URI', url: `${summary.subscriptionUrl}?format=raw` },
                ].map((item) => (
                  <div key={item.key}>
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-1">
                      <span>{item.label}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(item.key, item.url)}
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {copiedKey === item.key ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedKey === item.key ? 'کپی شد' : 'کپی'}</span>
                      </button>
                    </div>
                    <div
                      dir="ltr"
                      className="text-[11px] font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-700 dark:text-slate-300 break-all"
                    >
                      {item.url}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {summary.links.map((lk, idx) => (
                  <div key={idx}>
                    <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-1">
                      <span dir="ltr" className="font-mono">
                        {lk.inboundRemark} · {lk.protocol.toUpperCase()} / {lk.network} / {lk.security}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(`uri-${idx}`, lk.uri)}
                        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        {copiedKey === `uri-${idx}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedKey === `uri-${idx}` ? 'کپی شد' : 'کپی'}</span>
                      </button>
                    </div>
                    <div
                      dir="ltr"
                      className="text-[11px] font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-700 dark:text-slate-300 break-all max-h-28 overflow-y-auto"
                    >
                      {lk.uri}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
