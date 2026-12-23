import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Archive,
  FileCode2,
  LogOut,
  Menu,
  Moon,
  Network,
  RefreshCw,
  Server,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import type { AdminAccountPublic, AuthStatus, DashboardSnapshot } from './types';
import { api, setAuthToken } from './lib/api';
import { getRoleLabel } from './lib/format';
import { AuthGate } from './components/AuthGate';
import { OverviewView } from './components/OverviewView';
import { InboundsView } from './components/InboundsView';
import { ClientsView } from './components/ClientsView';
import { NodesView } from './components/NodesView';
import { CoreConfigView } from './components/CoreConfigView';
import { LogsBackupsView } from './components/LogsBackupsView';
import { SettingsView } from './components/SettingsView';

type TabId = 'overview' | 'inbounds' | 'clients' | 'nodes' | 'core' | 'logs' | 'settings';

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof Activity }> = [
  { id: 'overview', label: 'نمای کلی', icon: Activity },
  { id: 'inbounds', label: 'ورودی‌ها', icon: Network },
  { id: 'clients', label: 'کاربران و اشتراک', icon: Users },
  { id: 'nodes', label: 'نودها', icon: Server },
  { id: 'core', label: 'هسته و کانفیگ', icon: FileCode2 },
  { id: 'logs', label: 'گزارش‌ها و بکاپ', icon: Archive },
  { id: 'settings', label: 'تنظیمات و امنیت', icon: Settings },
];

export default function App() {
  const [dark, setDark] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [currentUser, setCurrentUser] = useState<AdminAccountPublic | null>(null);
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [clientInboundFilter, setClientInboundFilter] = useState('all');
  const [openCreateClientFlag, setOpenCreateClientFlag] = useState(false);
  const [reloadingCore, setReloadingCore] = useState(false);
  const [pollingTraffic, setPollingTraffic] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [dark]);

  const notify = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3500);
  }, []);

  const checkAuth = useCallback(async () => {
    try {
      const status = await api.authStatus();
      setAuthStatus(status);
      if (status.authenticated && status.user) {
        setCurrentUser(status.user);
      }
    } catch {
      setAuthStatus({ needsSetup: false, envConfigured: false, authenticated: false });
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const loadDashboard = useCallback(async () => {
    try {
      const data = await api.dashboard();
      setSnapshot(data);
      setCurrentUser(data.currentUser);
    } catch (err) {
      if (err instanceof Error && err.message.includes('منقضی')) {
        setAuthToken(null);
        setCurrentUser(null);
        setSnapshot(null);
        checkAuth();
      }
    }
  }, [checkAuth]);

  useEffect(() => {
    if (!currentUser) return;
    loadDashboard();
    const timer = setInterval(loadDashboard, 15_000);
    return () => clearInterval(timer);
  }, [currentUser, loadDashboard]);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Ignore network errors on logout
    }
    setAuthToken(null);
    setCurrentUser(null);
    setSnapshot(null);
    setActiveTab('overview');
    checkAuth();
  };

  const handleReloadCore = async () => {
    setReloadingCore(true);
    try {
      const res = await api.reloadCore();
      notify(`هسته بدون قطعی ریلود شد (نسخه #${res.revision}).`);
      loadDashboard();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ریلود هسته ناموفق بود.', 'error');
    } finally {
      setReloadingCore(false);
    }
  };

  const handlePollTraffic = async () => {
    setPollingTraffic(true);
    try {
      const res = await api.pollTraffic();
      setSnapshot(res.snapshot);
      if (res.disabledNow.length > 0) {
        notify(`دلتا ثبت شد · ${res.disabledNow.join(', ')} به‌صورت خودکار قطع شدند.`);
      } else {
        notify('آمار ترافیک و وضعیت نودها به‌روزرسانی شد.');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'به‌روزرسانی ترافیک ناموفق بود.', 'error');
    } finally {
      setPollingTraffic(false);
    }
  };

  const handleSelectTab = (tab: TabId) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    if (tab !== 'clients') {
      setClientInboundFilter('all');
      setOpenCreateClientFlag(false);
    }
  };

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
        در حال بارگذاری کنترل‌پلین...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthGate
        needsSetup={authStatus.needsSetup}
        envConfigured={authStatus.envConfigured}
        dark={dark}
        onToggleTheme={() => setDark((d) => !d)}
        onAuthenticated={(user) => {
          setAuthStatus({ needsSetup: false, envConfigured: authStatus.envConfigured, authenticated: true, user });
          setCurrentUser(user);
        }}
      />
    );
  }

  const activeNav = NAV_ITEMS.find((i) => i.id === activeTab) || NAV_ITEMS[0];
  const isSuper = currentUser.role === 'super_admin';
  const canMutate = currentUser.role !== 'auditor';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Right Sidebar (RTL native) */}
      <aside
        className={`fixed inset-y-0 right-0 z-50 w-64 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
              <rect width="28" height="28" rx="8" className="fill-blue-600" />
              <path
                d="M8.5 18.5L14 9.5L19.5 18.5M10.8 15.2H17.2"
                stroke="white"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="text-base font-bold tracking-tight whitespace-nowrap">رایا پنل</span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="بستن منو"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Account footer */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
          <div className="min-w-0">
            <div className="text-sm font-medium font-mono text-slate-900 dark:text-slate-100 truncate" dir="ltr">
              {currentUser.username}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {getRoleLabel(currentUser.role)}
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج از حساب</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="h-16 px-4 sm:px-6 bg-white/80 dark:bg-slate-900/80 backdrop-blur border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
              aria-label="باز کردن منو"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeNav.label}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="تغییر تم"
            >
              {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{dark ? 'روشن' : 'تیره'}</span>
            </button>

            {isSuper && (
              <button
                type="button"
                onClick={handleReloadCore}
                disabled={reloadingCore}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reloadingCore ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">ریلود هسته</span>
              </button>
            )}
          </div>
        </header>

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {!snapshot ? (
            <div className="py-20 text-center text-xs text-slate-500 dark:text-slate-400">
              در حال دریافت وضعیت هسته و کاربران...
            </div>
          ) : activeTab === 'overview' ? (
            <OverviewView
              data={snapshot}
              dark={dark}
              polling={pollingTraffic}
              onPollTraffic={handlePollTraffic}
              onOpenNewClient={() => {
                setOpenCreateClientFlag(true);
                setActiveTab('clients');
              }}
              onNavigate={(tab) => handleSelectTab(tab as TabId)}
            />
          ) : activeTab === 'inbounds' ? (
            <InboundsView
              inbounds={snapshot.inbounds}
              clients={snapshot.clients}
              nodes={snapshot.nodes}
              canManage={isSuper}
              onRefresh={loadDashboard}
              onNotify={notify}
              onViewClients={(ibId) => {
                setClientInboundFilter(ibId);
                setActiveTab('clients');
              }}
            />
          ) : activeTab === 'clients' ? (
            <ClientsView
              clients={snapshot.clients}
              inbounds={snapshot.inbounds}
              alertExpiryDays={snapshot.settings.alertExpiryDays}
              initialInboundFilter={clientInboundFilter}
              openCreateInitially={openCreateClientFlag}
              canMutate={canMutate}
              onClearCreateFlag={() => setOpenCreateClientFlag(false)}
              onRefresh={loadDashboard}
              onNotify={notify}
            />
          ) : activeTab === 'nodes' ? (
            <NodesView
              nodes={snapshot.nodes}
              canManage={isSuper}
              onRefresh={loadDashboard}
              onNotify={notify}
            />
          ) : activeTab === 'core' ? (
            <CoreConfigView
              defaultCore={snapshot.settings.coreType}
              canManage={isSuper}
              onRefresh={loadDashboard}
              onNotify={notify}
            />
          ) : activeTab === 'logs' ? (
            <LogsBackupsView
              logs={snapshot.logs}
              backups={snapshot.backups}
              inbounds={snapshot.inbounds}
              canManage={isSuper}
              onRefresh={loadDashboard}
              onNotify={notify}
            />
          ) : (
            <SettingsView
              settings={snapshot.settings}
              admins={snapshot.admins}
              currentUser={snapshot.currentUser}
              onRefresh={loadDashboard}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 left-5 z-50 px-4 py-2.5 rounded-lg text-xs font-medium shadow-lg border ${
            toast.type === 'error'
              ? 'bg-red-600 text-white border-red-500'
              : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-700 dark:border-slate-300'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
