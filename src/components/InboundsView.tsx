import { useState, type FormEvent } from 'react';
import {
  KeyRound,
  Plus,
  Power,
  RotateCcw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  Inbound,
  InboundClient,
  NetworkType,
  NodeAgent,
  ProtocolType,
  SecurityType,
} from '../types';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';

interface InboundsViewProps {
  inbounds: Inbound[];
  clients: InboundClient[];
  nodes: NodeAgent[];
  canManage: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onViewClients: (inboundId: string) => void;
}

export function InboundsView({
  inbounds,
  clients,
  nodes,
  canManage,
  onRefresh,
  onNotify,
  onViewClients,
}: InboundsViewProps) {
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [generatingKeys, setGeneratingKeys] = useState(false);

  const [remark, setRemark] = useState('');
  const [protocol, setProtocol] = useState<ProtocolType>('vless');
  const [port, setPort] = useState('');
  const [address, setAddress] = useState('');
  const [network, setNetwork] = useState<NetworkType>('tcp');
  const [security, setSecurity] = useState<SecurityType>('reality');
  const [nodeId, setNodeId] = useState('');
  const [realityDest, setRealityDest] = useState('');
  const [realitySni, setRealitySni] = useState('');
  const [realityPrivateKey, setRealityPrivateKey] = useState('');
  const [realityPublicKey, setRealityPublicKey] = useState('');
  const [realityShortIds, setRealityShortIds] = useState('');
  const [wsPath, setWsPath] = useState('');
  const [grpcServiceName, setGrpcServiceName] = useState('');
  const [tlsSni, setTlsSni] = useState('');

  const handleGenerateKeys = async () => {
    setGeneratingKeys(true);
    try {
      const keys = await api.generateRealityKeys();
      setRealityPrivateKey(keys.privateKey);
      setRealityPublicKey(keys.publicKey);
      setRealityShortIds(keys.shortIds.join(','));
      onNotify('جفت‌کلید X25519 Reality جدید تولید شد.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در تولید کلید', 'error');
    } finally {
      setGeneratingKeys(false);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.createInbound({
        remark: remark.trim(),
        protocol,
        port: Number(port),
        address: address.trim(),
        network,
        security,
        nodeId: nodeId || nodes[0]?.id,
        realityDest,
        realitySni,
        realityPrivateKey: realityPrivateKey || undefined,
        realityPublicKey: realityPublicKey || undefined,
        realityShortIds: realityShortIds || undefined,
        wsPath,
        wsHost: address.trim(),
        grpcServiceName,
        tlsSni,
      });
      setShowModal(false);
      setRemark('');
      setPort('');
      setAddress('');
      setRealityDest('');
      setRealitySni('');
      setRealityPrivateKey('');
      setRealityPublicKey('');
      setRealityShortIds('');
      setWsPath('');
      setGrpcServiceName('');
      setTlsSni('');
      onNotify('ورودی جدید با موفقیت ایجاد شد. برای اعمال، هسته را ریلود کنید.');
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در ساخت ورودی', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (ib: Inbound) => {
    try {
      await api.updateInbound(ib.id, { enabled: !ib.enabled });
      onNotify(`ورودی «${ib.remark}» ${!ib.enabled ? 'فعال' : 'غیرفعال'} شد.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در تغییر وضعیت', 'error');
    }
  };

  const handleResetTraffic = async (ib: Inbound) => {
    try {
      await api.updateInbound(ib.id, { resetTraffic: true });
      onNotify(`ترافیک ورودی «${ib.remark}» صفر شد.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در ریست ترافیک', 'error');
    }
  };

  const handleDelete = async (ib: Inbound) => {
    if (!confirm(`آیا از حذف ورودی «${ib.remark}» و تمام کاربران متصل به آن مطمئن هستید؟`)) return;
    try {
      await api.deleteInbound(ib.id);
      onNotify(`ورودی «${ib.remark}» حذف شد.`);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'خطا در حذف ورودی', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            مدیریت ورودی‌ها (Inbounds)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            تعریف پورت، پروتکل، لایه انتقال و امنیت TLS یا Reality روی نودها
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>افزودن ورودی جدید</span>
          </button>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {inbounds.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              هنوز هیچ ورودی‌ای تعریف نشده است.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              برای شروع، یک ورودی VLESS + Reality یا VLESS + WS + TLS بسازید.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 text-right">
                  <th className="font-medium py-3 px-5 whitespace-nowrap">نام ورودی</th>
                  <th className="font-medium py-3 px-4 whitespace-nowrap">پروتکل و انتقال</th>
                  <th className="font-medium py-3 px-4 whitespace-nowrap">پورت و آدرس</th>
                  <th className="font-medium py-3 px-4 whitespace-nowrap">کاربران</th>
                  <th className="font-medium py-3 px-4 whitespace-nowrap">مصرف کل</th>
                  <th className="font-medium py-3 px-4 whitespace-nowrap">وضعیت</th>
                  <th className="font-medium py-3 px-5 whitespace-nowrap text-left">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                {inbounds.map((ib) => {
                  const ibClients = clients.filter((c) => c.inboundId === ib.id);
                  const activeCount = ibClients.filter((c) => c.enabled).length;
                  const nodeName = nodes.find((n) => n.id === ib.nodeId)?.name || '—';
                  return (
                    <tr key={ib.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100" dir="ltr">
                          {ib.remark}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {nodeName}
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span className="font-mono">{ib.tag}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300 font-mono whitespace-nowrap" dir="ltr">
                        {ib.protocol.toUpperCase()} / {ib.network.toUpperCase()} / {ib.security.toUpperCase()}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100" dir="ltr">
                          :{ib.port}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[180px]" dir="ltr">
                          {ib.address}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onViewClients(ib.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline font-mono tabular-nums cursor-pointer"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>
                            {activeCount} / {ibClients.length}
                          </span>
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap" dir="ltr">
                        {formatBytes(ib.upBytes + ib.downBytes, 1)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            ib.enabled
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {ib.enabled ? 'فعال' : 'غیرفعال'}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap text-left">
                        {canManage ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleToggle(ib)}
                              title={ib.enabled ? 'غیرفعال کردن' : 'فعال کردن'}
                              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <Power className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResetTraffic(ib)}
                              title="صفر کردن ترافیک"
                              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(ib)}
                              title="حذف ورودی"
                              className="p-2 rounded-lg text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">فقط مشاهده</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Inbound Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                ساخت ورودی جدید
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    نام ورودی (Remark)
                  </label>
                  <input
                    type="text"
                    required
                    value={remark}
                    onChange={(e) => setRemark(e.target.value)}
                    placeholder=""
                    dir="ltr"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    نود میزبان
                  </label>
                  <select
                    value={nodeId}
                    onChange={(e) => setNodeId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">بدون نود</option>
                    {nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    پروتکل
                  </label>
                  <select
                    value={protocol}
                    onChange={(e) => setProtocol(e.target.value as ProtocolType)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="vless">VLESS</option>
                    <option value="vmess">VMess</option>
                    <option value="trojan">Trojan</option>
                    <option value="shadowsocks">Shadowsocks 2022</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    پورت شنود
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    required
                    dir="ltr"
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    لایه انتقال (Transport)
                  </label>
                  <select
                    value={network}
                    onChange={(e) => setNetwork(e.target.value as NetworkType)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="tcp">TCP</option>
                    <option value="ws">WebSocket</option>
                    <option value="grpc">gRPC</option>
                    <option value="xhttp">XHTTP</option>
                    <option value="httpupgrade">HTTPUpgrade</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    امنیت (Security)
                  </label>
                  <select
                    value={security}
                    onChange={(e) => setSecurity(e.target.value as SecurityType)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="reality">Reality</option>
                    <option value="tls">TLS</option>
                    <option value="none">None</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  دامنه یا IP عمومی سرور (برای لینک اتصال)
                </label>
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              {(network === 'ws' || network === 'httpupgrade') && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    مسیر WebSocket Path
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={wsPath}
                    onChange={(e) => setWsPath(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              {network === 'grpc' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    نام سرویس gRPC
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={grpcServiceName}
                    onChange={(e) => setGrpcServiceName(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              {security === 'tls' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    نام سرور TLS (SNI)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={tlsSni}
                    onChange={(e) => setTlsSni(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              {security === 'reality' && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      تنظیمات Reality و کلید X25519
                    </span>
                    <button
                      type="button"
                      onClick={handleGenerateKeys}
                      disabled={generatingKeys}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>{generatingKeys ? 'در حال تولید...' : 'تولید کلید X25519'}</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        مقصد Dest
                      </label>
                      <input
                        type="text"
                        required
                        dir="ltr"
                        value={realityDest}
                        onChange={(e) => setRealityDest(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                        SNI (با کاما جدا کنید)
                      </label>
                      <input
                        type="text"
                        required
                        dir="ltr"
                        value={realitySni}
                        onChange={(e) => setRealitySni(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                      Public Key (در صورت خالی بودن به‌صورت خودکار ساخته می‌شود)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={realityPublicKey}
                      onChange={(e) => setRealityPublicKey(e.target.value)}
                      placeholder="خودکار توسط سرور تولید می‌شود"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'در حال ثبت...' : 'ذخیره ورودی'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
