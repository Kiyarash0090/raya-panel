import { useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { KeyRound, Plus, Save, ShieldCheck, Trash2 } from 'lucide-react';
import type { AdminAccountPublic, AdminRole, PanelSettings } from '../types';
import { api } from '../lib/api';
import { getRoleLabel } from '../lib/format';

interface SettingsViewProps {
  settings: PanelSettings;
  admins: AdminAccountPublic[];
  currentUser: AdminAccountPublic;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SettingsView({
  settings,
  admins,
  currentUser,
  onRefresh,
  onNotify,
}: SettingsViewProps) {
  const isSuper = currentUser.role === 'super_admin';
  const [form, setForm] = useState<PanelSettings>(settings);
  const [ipText, setIpText] = useState(settings.ipAllowlist.join(', '));
  const [saving, setSaving] = useState(false);

  // 2FA Enrollment state
  const [twoFaSecret, setTwoFaSecret] = useState('');
  const [twoFaQr, setTwoFaQr] = useState('');
  const [twoFaCode, setTwoFaCode] = useState('');

  // New Admin / Reseller state
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('reseller');
  const [newQuota, setNewQuota] = useState('500');
  const [newMaxUsers, setNewMaxUsers] = useState('50');
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const ipAllowlist = ipText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await api.updateSettings({
        ...form,
        ipAllowlist,
      });
      onNotify('تنظیمات پنل ذخیره شد.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePrepare2FA = async () => {
    try {
      const res = await api.prepare2FA();
      setTwoFaSecret(res.secret);
      const url = await QRCode.toDataURL(res.otpAuthUri, { width: 180, margin: 2 });
      setTwoFaQr(url);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در تولید کلید 2FA', 'error');
    }
  };

  const handleEnable2FA = async () => {
    try {
      await api.enable2FA(twoFaSecret, twoFaCode);
      setTwoFaSecret('');
      setTwoFaQr('');
      setTwoFaCode('');
      onNotify('احراز هویت دو مرحله‌ای (2FA) فعال شد.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'کد تایید نامعتبر است', 'error');
    }
  };

  const handleDisable2FA = async () => {
    if (!confirm('احراز هویت دو مرحله‌ای غیرفعال شود؟')) return;
    try {
      await api.disable2FA();
      onNotify('احراز هویت دو مرحله‌ای غیرفعال شد.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در غیرفعال‌سازی 2FA', 'error');
    }
  };

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingAdmin(true);
    try {
      await api.createAdmin({
        username: newUsername.trim(),
        password: newPassword,
        role: newRole,
        quotaGB: Number(newQuota) || 0,
        maxUsers: Number(newMaxUsers) || 0,
      });
      setNewUsername('');
      setNewPassword('');
      onNotify('حساب جدید با موفقیت ایجاد شد.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در ایجاد حساب', 'error');
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleDeleteAdmin = async (adm: AdminAccountPublic) => {
    if (!confirm(`حساب «${adm.username}» حذف شود؟`)) return;
    try {
      await api.deleteAdmin(adm.id);
      onNotify(`حساب «${adm.username}» حذف شد.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در حذف حساب', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          تنظیمات، SSL، اعلان تلگرام و دسترسی‌ها
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          مدیریت دامنه اشتراک، گواهی معکوس (Caddy / Nginx + ACME)، احراز هویت دو مرحله‌ای و نقش‌های RBAC
        </p>
      </div>

      {/* Main settings form */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-200 dark:border-slate-800">
              اشتراک و SSL / Reverse Proxy
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                عنوان نمایشی پروفایل اشتراک
              </label>
              <input
                type="text"
                disabled={!isSuper}
                value={form.subscriptionTitle}
                onChange={(e) => setForm({ ...form, subscriptionTitle: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                دامنه سرویس اشتراک
              </label>
              <input
                type="text"
                dir="ltr"
                disabled={!isSuper}
                value={form.subscriptionDomain}
                onChange={(e) => setForm({ ...form, subscriptionDomain: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  دامنه SSL پنل
                </label>
                <input
                  type="text"
                  dir="ltr"
                  disabled={!isSuper}
                  value={form.sslDomain}
                  onChange={(e) => setForm({ ...form, sslDomain: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  پراکسی معکوس
                </label>
                <select
                  disabled={!isSuper}
                  value={form.sslProvider}
                  onChange={(e) =>
                    setForm({ ...form, sslProvider: e.target.value as 'caddy' | 'nginx-acme' })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                >
                  <option value="caddy">Caddy (Auto HTTPS)</option>
                  <option value="nginx-acme">Nginx + ACME</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  بازه آپدیت ساب (ساعت)
                </label>
                <input
                  type="number"
                  min={1}
                  max={168}
                  dir="ltr"
                  disabled={!isSuper}
                  value={form.profileUpdateInterval}
                  onChange={(e) => setForm({ ...form, profileUpdateInterval: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  هشدار انقضا (روز قبل)
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  dir="ltr"
                  disabled={!isSuper}
                  value={form.alertExpiryDays}
                  onChange={(e) => setForm({ ...form, alertExpiryDays: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-200 dark:border-slate-800">
              اعلان تلگرام، امنیت و شبیه‌ساز ترافیک
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Chat ID مدیر تلگرام
              </label>
              <input
                type="text"
                dir="ltr"
                disabled={!isSuper}
                value={form.telegramChatId}
                onChange={(e) => setForm({ ...form, telegramChatId: e.target.value })}
                placeholder="123456789"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                توکن ربات تلگرام از متغیر محیطی سرور خوانده می‌شود:{' '}
                <strong className={settings.telegramBotTokenSet ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                  {settings.telegramBotTokenSet ? 'تنظیم شده' : 'تنظیم نشده'}
                </strong>
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                لیست سفید IP پنل (با کاما جدا کنید · خالی = همه IPها)
              </label>
              <input
                type="text"
                dir="ltr"
                disabled={!isSuper}
                value={ipText}
                onChange={(e) => setIpText(e.target.value)}
                placeholder="203.0.113.10, 198.51.100.5"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isSuper}
                  checked={form.alertAt80}
                  onChange={(e) => setForm({ ...form, alertAt80: e.target.checked })}
                />
                <span>ثبت و ارسال هشدار در مصرف ۸۰٪ حجم کاربر</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isSuper}
                  checked={form.alertAt100}
                  onChange={(e) => setForm({ ...form, alertAt100: e.target.checked })}
                />
                <span>قطع خودکار و اعلان در اتمام ۱۰۰٪ حجم</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!isSuper}
                  checked={form.labTrafficSimulation}
                  onChange={(e) => setForm({ ...form, labTrafficSimulation: e.target.checked })}
                />
                <span>فعال‌بودن شبیه‌ساز آزمایشی ترافیک (برای تست قطع خودکار و نمودارها)</span>
              </label>
            </div>
          </div>
        </div>

        {isSuper && (
          <div className="flex justify-end pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}</span>
            </button>
          </div>
        )}
      </form>

      {/* 2FA TOTP Enrollment */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                احراز هویت دو مرحله‌ای (TOTP 2FA)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                وضعیت حساب شما ({currentUser.username}):{' '}
                <strong className={currentUser.twoFactorEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300'}>
                  {currentUser.twoFactorEnabled ? 'فعال' : 'غیرفعال'}
                </strong>
              </p>
            </div>
          </div>

          {currentUser.twoFactorEnabled ? (
            <button
              type="button"
              onClick={handleDisable2FA}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
            >
              غیرفعال کردن 2FA
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePrepare2FA}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>راه‌اندازی 2FA</span>
            </button>
          )}
        </div>

        {twoFaSecret && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-6">
            {twoFaQr && (
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <img src={twoFaQr} alt="2FA QR Code" className="w-[150px] h-[150px]" />
              </div>
            )}
            <div className="space-y-3 flex-1 min-w-[240px]">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                کد QR را با Google Authenticator یا Aegis اسکن کنید و کد ۶ رقمی نمایش‌داده‌شده را وارد نمایید.
              </p>
              <div className="text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-slate-700 dark:text-slate-300" dir="ltr">
                {twoFaSecret}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  maxLength={6}
                  inputMode="numeric"
                  value={twoFaCode}
                  onChange={(e) => setTwoFaCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="w-36 px-3 py-2 text-sm font-mono tracking-widest rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleEnable2FA}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  تایید و فعال‌سازی
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* RBAC Admins / Resellers */}
      {isSuper && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              مدیریت نقش‌ها و فروشندگان (RBAC)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              تعریف ادمین کل، ریسلر (با سقف حجم و تعداد کاربر) و ناظر حسابداری
            </p>
          </div>

          <form onSubmit={handleCreateAdmin} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">نام کاربری</label>
              <input
                type="text"
                required
                dir="ltr"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="reseller_01"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">رمز عبور</label>
              <input
                type="password"
                required
                minLength={8}
                dir="ltr"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="حداقل ۸ کاراکتر"
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">نقش</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as AdminRole)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="reseller">ریسلر</option>
                <option value="auditor">حسابداری / ناظر</option>
                <option value="super_admin">ادمین کل</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">سقف حجم (GB)</label>
              <input
                type="number"
                min={0}
                dir="ltr"
                value={newQuota}
                onChange={(e) => setNewQuota(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">سقف کاربر</label>
              <input
                type="number"
                min={0}
                dir="ltr"
                value={newMaxUsers}
                onChange={(e) => setNewMaxUsers(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={creatingAdmin}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>افزودن</span>
            </button>
          </form>

          <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-4">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-500 dark:text-slate-400 text-right border-b border-slate-200 dark:border-slate-800">
                  <th className="font-medium py-2.5 px-4">نام کاربری</th>
                  <th className="font-medium py-2.5 px-4">نقش</th>
                  <th className="font-medium py-2.5 px-4">مصرف / سقف حجم</th>
                  <th className="font-medium py-2.5 px-4">کاربران</th>
                  <th className="font-medium py-2.5 px-4">2FA</th>
                  <th className="font-medium py-2.5 px-4 text-left">حذف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                {admins.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-4 text-xs font-mono text-slate-900 dark:text-slate-100" dir="ltr">
                      {a.username}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {getRoleLabel(a.role)}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300" dir="ltr">
                      {a.usedGB} / {a.quotaGB > 0 ? `${a.quotaGB} GB` : '∞'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300" dir="ltr">
                      {a.currentUsers} / {a.maxUsers > 0 ? a.maxUsers : '∞'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {a.twoFactorEnabled ? 'فعال' : 'غیرفعال'}
                    </td>
                    <td className="py-3 px-4 text-left">
                      {a.id !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAdmin(a)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          title="حذف حساب"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
