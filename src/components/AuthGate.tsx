import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, Sun, Moon } from 'lucide-react';
import type { AdminAccountPublic } from '../types';
import { api, ApiError, setAuthToken } from '../lib/api';

interface AuthGateProps {
  needsSetup: boolean;
  envConfigured: boolean;
  dark: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (user: AdminAccountPublic) => void;
}

export function AuthGate({
  needsSetup,
  envConfigured,
  dark,
  onToggleTheme,
  onAuthenticated,
}: AuthGateProps) {
  const [username, setUsername] = useState(needsSetup ? 'admin' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [requires2FA, setRequires2FA] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsSetup) {
      if (password.length < 8) {
        setError('رمز عبور مدیر باید حداقل ۸ کاراکتر باشد.');
        return;
      }
      if (password !== confirmPassword) {
        setError('تکرار رمز عبور مطابقت ندارد.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const result = needsSetup
        ? await api.setupAdmin(username.trim(), password)
        : await api.login(username.trim(), password, otpCode.trim() || undefined);
      setAuthToken(result.token);
      onAuthenticated(result.user);
    } catch (err) {
      if (err instanceof ApiError && err.data?.requires2FA) {
        setRequires2FA(true);
      }
      setError(err instanceof Error ? err.message : 'ورود ناموفق بود.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800/80">
        <div className="flex items-center gap-3">
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            fill="none"
            className="shrink-0"
            aria-hidden="true"
          >
            <rect width="28" height="28" rx="8" className="fill-blue-600" />
            <path
              d="M8.5 18.5L14 9.5L19.5 18.5M10.8 15.2H17.2"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-base font-bold tracking-tight">رایا پنل</span>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors"
          aria-label="تغییر تم"
        >
          {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{dark ? 'روشن' : 'تیره'}</span>
        </button>
      </div>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-7">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              {needsSetup ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {needsSetup ? 'راه‌اندازی اولیه حساب مدیر' : 'ورود به کنترل‌پلین'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {needsSetup
                  ? 'برای محافظت از پنل، رمز عبور مدیر کل را همین حالا تنظیم کنید.'
                  : 'مدیریت ورودی‌ها، کاربران، اشتراک‌ها و نودهای Xray / sing-box'}
              </p>
            </div>
          </div>

          {envConfigured && !needsSetup && (
            <div className="mb-4 text-xs text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/70 rounded-lg px-3.5 py-2.5 border border-slate-200 dark:border-slate-700/60">
              اعتبارنامه مدیر از متغیر محیطی سرور خوانده می‌شود.
            </div>
          )}

          {error && (
            <div className="mb-4 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 rounded-lg px-3.5 py-2.5">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="auth-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                نام کاربری
              </label>
              <input
                id="auth-username"
                type="text"
                dir="ltr"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                رمز عبور
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  required
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  aria-label="نمایش یا مخفی‌کردن رمز"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div>
                <label htmlFor="auth-confirm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  تکرار رمز عبور
                </label>
                <input
                  id="auth-confirm"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
                />
              </div>
            )}

            {requires2FA && !needsSetup && (
              <div>
                <label htmlFor="auth-otp" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  کد تایید دو مرحله‌ای (۶ رقمی)
                </label>
                <div className="relative">
                  <input
                    id="auth-otp"
                    type="text"
                    dir="ltr"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono tracking-widest rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40 focus:border-blue-600"
                  />
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors cursor-pointer"
            >
              {submitting
                ? 'در حال بررسی...'
                : needsSetup
                ? 'ذخیره و ورود به پنل'
                : 'ورود به داشبورد'}
            </button>
          </form>

          <p className="mt-5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            نشست امن به‌صورت موقت در حافظه نگهداری می‌شود و رمز عبور با الگوریتم scrypt و نمک تصادفی روی سرور ذخیره می‌گردد.
          </p>
        </div>
      </main>
    </div>
  );
}
