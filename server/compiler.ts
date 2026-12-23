import type {
  CoreType,
  Inbound,
  InboundClient,
  PanelSettings,
  ValidationIssue,
} from '../src/types.ts';

export function buildXrayConfig(
  inbounds: Inbound[],
  clients: InboundClient[],
  settings: PanelSettings
) {
  const activeInbounds = inbounds.filter((i) => i.enabled);
  const compiledInbounds: Record<string, unknown>[] = [
    {
      listen: '127.0.0.1',
      port: settings.xrayApiPort || 62789,
      protocol: 'dokodemo-door',
      settings: { address: '127.0.0.1' },
      tag: 'api',
    },
  ];

  for (const ib of activeInbounds) {
    const ibClients = clients.filter((c) => c.inboundId === ib.id && c.enabled);
    let ibSettings: Record<string, unknown> = {};

    if (ib.protocol === 'vless') {
      ibSettings = {
        decryption: 'none',
        clients: ibClients.map((c) => ({
          id: c.uuid,
          email: c.email,
          ...(c.flow ? { flow: c.flow } : {}),
        })),
      };
    } else if (ib.protocol === 'vmess') {
      ibSettings = {
        clients: ibClients.map((c) => ({
          id: c.uuid,
          email: c.email,
          alterId: 0,
        })),
      };
    } else if (ib.protocol === 'trojan') {
      ibSettings = {
        clients: ibClients.map((c) => ({
          password: c.password,
          email: c.email,
        })),
      };
    } else if (ib.protocol === 'shadowsocks') {
      ibSettings = {
        method: ib.streamSettings.ssMethod || '2022-blake3-aes-128-gcm',
        password: ib.streamSettings.ssServerPassword || '',
        network: 'tcp,udp',
        clients: ibClients.map((c) => ({
          password: c.password,
          email: c.email,
        })),
      };
    }

    const streamSettings: Record<string, unknown> = {
      network: ib.network,
      security: ib.security,
    };

    if (ib.network === 'ws') {
      streamSettings.wsSettings = {
        path: ib.streamSettings.wsPath || '/ws',
        headers: ib.streamSettings.wsHost ? { Host: ib.streamSettings.wsHost } : {},
      };
    } else if (ib.network === 'grpc') {
      streamSettings.grpcSettings = {
        serviceName: ib.streamSettings.grpcServiceName || 'raya-grpc',
        multiMode: true,
      };
    } else if (ib.network === 'xhttp') {
      streamSettings.xhttpSettings = {
        path: ib.streamSettings.xhttpPath || '/xhttp',
        mode: ib.streamSettings.xhttpMode || 'auto',
      };
    } else if (ib.network === 'httpupgrade') {
      streamSettings.httpupgradeSettings = {
        path: ib.streamSettings.wsPath || '/upgrade',
        host: ib.streamSettings.wsHost || '',
      };
    }

    if (ib.security === 'reality' && ib.streamSettings.reality) {
      streamSettings.realitySettings = {
        show: false,
        dest: ib.streamSettings.reality.dest,
        xver: 0,
        serverNames: ib.streamSettings.reality.serverNames,
        privateKey: ib.streamSettings.reality.privateKey,
        shortIds: ib.streamSettings.reality.shortIds,
      };
    } else if (ib.security === 'tls' && ib.streamSettings.tls) {
      streamSettings.tlsSettings = {
        serverName: ib.streamSettings.tls.serverName,
        alpn: ib.streamSettings.tls.alpn,
        certificates: [
          {
            certificateFile: ib.streamSettings.tls.certFile,
            keyFile: ib.streamSettings.tls.keyFile,
          },
        ],
      };
    }

    compiledInbounds.push({
      tag: ib.tag,
      listen: ib.listen || '0.0.0.0',
      port: ib.port,
      protocol: ib.protocol,
      settings: ibSettings,
      streamSettings,
      sniffing: {
        enabled: ib.sniffing,
        destOverride: ['http', 'tls', 'quic'],
        routeOnly: true,
      },
    });
  }

  return {
    log: { loglevel: 'warning' },
    api: {
      tag: 'api',
      services: ['HandlerService', 'LoggerService', 'StatsService'],
    },
    stats: {},
    policy: {
      levels: {
        '0': {
          statsUserUplink: true,
          statsUserDownlink: true,
          statsUserOnline: true,
        },
      },
      system: {
        statsInboundUplink: true,
        statsInboundDownlink: true,
        statsOutboundUplink: true,
        statsOutboundDownlink: true,
      },
    },
    inbounds: compiledInbounds,
    outbounds: [
      { tag: 'direct', protocol: 'freedom', settings: { domainStrategy: 'UseIP' } },
      { tag: 'blocked', protocol: 'blackhole', settings: {} },
    ],
    routing: {
      domainStrategy: 'IPIfNonMatch',
      rules: [
        { type: 'field', inboundTag: ['api'], outboundTag: 'api' },
        { type: 'field', ip: ['geoip:private'], outboundTag: 'blocked' },
        { type: 'field', protocol: ['bittorrent'], outboundTag: 'blocked' },
      ],
    },
  };
}

export function buildSingBoxConfig(
  inbounds: Inbound[],
  clients: InboundClient[],
  settings: PanelSettings
) {
  const activeInbounds = inbounds.filter((i) => i.enabled);
  const compiled = activeInbounds.map((ib) => {
    const ibClients = clients.filter((c) => c.inboundId === ib.id && c.enabled);
    const base: Record<string, unknown> = {
      type: ib.protocol,
      tag: ib.tag,
      listen: ib.listen || '::',
      listen_port: ib.port,
      sniff: ib.sniffing,
    };

    if (ib.protocol === 'vless') {
      base.users = ibClients.map((c) => ({
        name: c.email,
        uuid: c.uuid,
        ...(c.flow ? { flow: c.flow } : {}),
      }));
    } else if (ib.protocol === 'vmess') {
      base.users = ibClients.map((c) => ({
        name: c.email,
        uuid: c.uuid,
        alterId: 0,
      }));
    } else if (ib.protocol === 'trojan') {
      base.users = ibClients.map((c) => ({
        name: c.email,
        password: c.password,
      }));
    } else if (ib.protocol === 'shadowsocks') {
      base.method = ib.streamSettings.ssMethod || '2022-blake3-aes-128-gcm';
      base.password = ib.streamSettings.ssServerPassword || '';
      base.users = ibClients.map((c) => ({
        name: c.email,
        password: c.password,
      }));
    }

    if (ib.network === 'ws') {
      base.transport = {
        type: 'ws',
        path: ib.streamSettings.wsPath || '/ws',
        headers: ib.streamSettings.wsHost ? { Host: ib.streamSettings.wsHost } : {},
      };
    } else if (ib.network === 'grpc') {
      base.transport = {
        type: 'grpc',
        service_name: ib.streamSettings.grpcServiceName || 'raya-grpc',
      };
    }

    if (ib.security === 'reality' && ib.streamSettings.reality) {
      const [server, portStr] = ib.streamSettings.reality.dest.split(':');
      base.tls = {
        enabled: true,
        server_name: ib.streamSettings.reality.serverNames[0] || server,
        reality: {
          enabled: true,
          handshake: {
            server: server || 'www.microsoft.com',
            server_port: Number(portStr) || 443,
          },
          private_key: ib.streamSettings.reality.privateKey,
          short_id: ib.streamSettings.reality.shortIds,
        },
      };
    } else if (ib.security === 'tls' && ib.streamSettings.tls) {
      base.tls = {
        enabled: true,
        server_name: ib.streamSettings.tls.serverName,
        alpn: ib.streamSettings.tls.alpn,
        certificate_path: ib.streamSettings.tls.certFile,
        key_path: ib.streamSettings.tls.keyFile,
      };
    }

    return base;
  });

  return {
    log: { level: 'warn', timestamp: true },
    experimental: {
      clash_api: {
        external_controller: `127.0.0.1:${settings.xrayApiPort || 62789}`,
      },
    },
    inbounds: compiled,
    outbounds: [
      { type: 'direct', tag: 'direct' },
      { type: 'block', tag: 'block' },
    ],
    route: {
      rules: [
        { ip_is_private: true, outbound: 'block' },
        { protocol: 'bittorrent', outbound: 'block' },
      ],
    },
  };
}

export function buildCoreConfig(
  format: CoreType,
  inbounds: Inbound[],
  clients: InboundClient[],
  settings: PanelSettings
) {
  return format === 'sing-box'
    ? buildSingBoxConfig(inbounds, clients, settings)
    : buildXrayConfig(inbounds, clients, settings);
}

export function validateCoreConfig(
  inbounds: Inbound[],
  clients: InboundClient[],
  settings: PanelSettings
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const usedPorts = new Map<number, string>();
  const usedTags = new Set<string>();
  const usedEmails = new Set<string>();

  for (const ib of inbounds) {
    if (usedTags.has(ib.tag)) {
      issues.push({
        severity: 'error',
        code: 'DUPLICATE_TAG',
        path: `inbounds.${ib.tag}`,
        message: `تگ ورودی «${ib.tag}» تکراری است.`,
      });
    }
    usedTags.add(ib.tag);

    if (ib.port < 1 || ib.port > 65535 || !Number.isInteger(ib.port)) {
      issues.push({
        severity: 'error',
        code: 'INVALID_PORT',
        path: `inbounds.${ib.tag}.port`,
        message: `پورت ${ib.port} نامعتبر است (بازه مجاز ۱ تا ۶۵۵۳۵).`,
      });
    }

    if (ib.enabled) {
      if (usedPorts.has(ib.port)) {
        issues.push({
          severity: 'error',
          code: 'PORT_CONFLICT',
          path: `inbounds.${ib.tag}.port`,
          message: `تداخل پورت ${ib.port} بین «${usedPorts.get(ib.port)}» و «${ib.remark}».`,
        });
      }
      if (ib.port === settings.xrayApiPort) {
        issues.push({
          severity: 'error',
          code: 'API_PORT_CONFLICT',
          path: `inbounds.${ib.tag}.port`,
          message: `پورت ${ib.port} با پورت داخلی gRPC API هسته (${settings.xrayApiPort}) تداخل دارد.`,
        });
      }
      usedPorts.set(ib.port, ib.remark);
    }

    if (ib.security === 'reality') {
      const r = ib.streamSettings.reality;
      if (!r?.privateKey || !r?.publicKey) {
        issues.push({
          severity: 'error',
          code: 'MISSING_REALITY_KEY',
          path: `inbounds.${ib.tag}.streamSettings.reality`,
          message: `ورودی Reality «${ib.remark}» فاقد کلید X25519 است.`,
        });
      }
      if (!r?.serverNames?.length) {
        issues.push({
          severity: 'error',
          code: 'MISSING_SNI',
          path: `inbounds.${ib.tag}.streamSettings.reality.serverNames`,
          message: `ورودی Reality «${ib.remark}» حداقل به یک SNI نیاز دارد.`,
        });
      }
      if (!r?.shortIds?.length) {
        issues.push({
          severity: 'warning',
          code: 'EMPTY_SHORT_ID',
          path: `inbounds.${ib.tag}.streamSettings.reality.shortIds`,
          message: `توصیه می‌شود برای «${ib.remark}» حداقل یک ShortId تعریف کنید.`,
        });
      }
    }

    if (ib.security === 'tls') {
      const t = ib.streamSettings.tls;
      if (!t?.certFile || !t?.keyFile) {
        issues.push({
          severity: 'error',
          code: 'MISSING_TLS_CERT',
          path: `inbounds.${ib.tag}.streamSettings.tls`,
          message: `مسیر گواهی SSL یا کلید خصوصی برای «${ib.remark}» خالی است.`,
        });
      }
    }

    if (ib.protocol === 'shadowsocks' && ib.streamSettings.ssMethod === 'aes-256-cfb') {
      issues.push({
        severity: 'warning',
        code: 'LEGACY_CIPHER',
        path: `inbounds.${ib.tag}.settings.method`,
        message: `رمزنگاری قدیمی در «${ib.remark}» توصیه نمی‌شود؛ از 2022-blake3-aes-128-gcm استفاده کنید.`,
      });
    }
  }

  for (const c of clients) {
    if (usedEmails.has(c.email.toLowerCase())) {
      issues.push({
        severity: 'error',
        code: 'DUPLICATE_EMAIL',
        path: `clients.${c.email}`,
        message: `شناسه کاربری «${c.email}» تکراری است.`,
      });
    }
    usedEmails.add(c.email.toLowerCase());

    const parent = inbounds.find((i) => i.id === c.inboundId);
    if (!parent) {
      issues.push({
        severity: 'error',
        code: 'ORPHAN_CLIENT',
        path: `clients.${c.email}`,
        message: `کاربر «${c.email}» به یک ورودی نامعتبر متصل است.`,
      });
      continue;
    }

    if ((parent.protocol === 'vless' || parent.protocol === 'vmess') && !/^[0-9a-f-]{36}$/i.test(c.uuid)) {
      issues.push({
        severity: 'error',
        code: 'INVALID_UUID',
        path: `clients.${c.email}.uuid`,
        message: `UUID کاربر «${c.email}» ساختار استاندارد RFC-4122 ندارد.`,
      });
    }
  }

  return issues;
}

export function buildClientShareUri(inbound: Inbound, client: InboundClient): string {
  const host = inbound.address || 'edge.raya.example';
  const remark = encodeURIComponent(`${inbound.remark}-${client.email}`);

  if (inbound.protocol === 'vless') {
    const params = new URLSearchParams();
    params.set('type', inbound.network);
    params.set('security', inbound.security);
    if (client.flow && inbound.network === 'tcp' && (inbound.security === 'reality' || inbound.security === 'tls')) {
      params.set('flow', client.flow);
    }
    if (inbound.security === 'reality' && inbound.streamSettings.reality) {
      const r = inbound.streamSettings.reality;
      params.set('pbk', r.publicKey);
      params.set('fp', r.fingerprint || 'chrome');
      params.set('sni', r.serverNames[0] || 'www.microsoft.com');
      params.set('sid', r.shortIds[0] || '');
      params.set('spx', r.spiderX || '/');
    } else if (inbound.security === 'tls' && inbound.streamSettings.tls) {
      const t = inbound.streamSettings.tls;
      params.set('sni', t.serverName || host);
      params.set('fp', t.fingerprint || 'chrome');
      if (t.alpn?.length) params.set('alpn', t.alpn.join(','));
    }
    if (inbound.network === 'ws') {
      params.set('path', inbound.streamSettings.wsPath || '/ws');
      if (inbound.streamSettings.wsHost) params.set('host', inbound.streamSettings.wsHost);
    } else if (inbound.network === 'grpc') {
      params.set('serviceName', inbound.streamSettings.grpcServiceName || 'raya-grpc');
      params.set('mode', 'gun');
    } else if (inbound.network === 'xhttp') {
      params.set('path', inbound.streamSettings.xhttpPath || '/xhttp');
      params.set('mode', inbound.streamSettings.xhttpMode || 'auto');
    }
    return `vless://${client.uuid}@${host}:${inbound.port}?${params.toString()}#${remark}`;
  }

  if (inbound.protocol === 'vmess') {
    const payload = {
      v: '2',
      ps: `${inbound.remark}-${client.email}`,
      add: host,
      port: String(inbound.port),
      id: client.uuid,
      aid: '0',
      scy: 'auto',
      net: inbound.network,
      type: 'none',
      host: inbound.streamSettings.wsHost || inbound.streamSettings.tls?.serverName || '',
      path: inbound.streamSettings.wsPath || inbound.streamSettings.grpcServiceName || '',
      tls: inbound.security === 'tls' ? 'tls' : '',
      sni: inbound.streamSettings.tls?.serverName || host,
      fp: inbound.streamSettings.tls?.fingerprint || 'chrome',
    };
    return `vmess://${Buffer.from(JSON.stringify(payload)).toString('base64')}`;
  }

  if (inbound.protocol === 'trojan') {
    const params = new URLSearchParams();
    params.set('type', inbound.network);
    params.set('security', inbound.security);
    if (inbound.security === 'tls' && inbound.streamSettings.tls) {
      params.set('sni', inbound.streamSettings.tls.serverName || host);
      params.set('fp', inbound.streamSettings.tls.fingerprint || 'chrome');
      if (inbound.streamSettings.tls.alpn?.length) {
        params.set('alpn', inbound.streamSettings.tls.alpn.join(','));
      }
    }
    if (inbound.network === 'grpc') {
      params.set('serviceName', inbound.streamSettings.grpcServiceName || 'raya-grpc');
    } else if (inbound.network === 'ws') {
      params.set('path', inbound.streamSettings.wsPath || '/ws');
    }
    return `trojan://${encodeURIComponent(client.password)}@${host}:${inbound.port}?${params.toString()}#${remark}`;
  }

  // Shadowsocks
  const method = inbound.streamSettings.ssMethod || '2022-blake3-aes-128-gcm';
  const auth = `${method}:${inbound.streamSettings.ssServerPassword ? `${inbound.streamSettings.ssServerPassword}:` : ''}${client.password}`;
  return `ss://${Buffer.from(auth).toString('base64url')}@${host}:${inbound.port}#${remark}`;
}

export function buildClashYaml(inbounds: Inbound[], client: InboundClient, subTitle: string): string {
  const proxies: string[] = [];
  const names: string[] = [];
  for (const ib of inbounds) {
    const name = `${ib.remark}-${client.email}`;
    names.push(name);
    if (ib.protocol === 'vless') {
      const tlsBlock =
        ib.security === 'reality' && ib.streamSettings.reality
          ? `    tls: true\n    servername: ${ib.streamSettings.reality.serverNames[0]}\n    client-fingerprint: ${ib.streamSettings.reality.fingerprint}\n    reality-opts:\n      public-key: ${ib.streamSettings.reality.publicKey}\n      short-id: ${ib.streamSettings.reality.shortIds[0] || ''}`
          : ib.security === 'tls'
          ? `    tls: true\n    servername: ${ib.streamSettings.tls?.serverName || ib.address}`
          : `    tls: false`;
      proxies.push(
        `  - name: "${name}"\n    type: vless\n    server: ${ib.address}\n    port: ${ib.port}\n    uuid: ${client.uuid}\n    network: ${ib.network}\n${client.flow ? `    flow: ${client.flow}\n` : ''}${tlsBlock}`
      );
    } else if (ib.protocol === 'trojan') {
      proxies.push(
        `  - name: "${name}"\n    type: trojan\n    server: ${ib.address}\n    port: ${ib.port}\n    password: "${client.password}"\n    sni: ${ib.streamSettings.tls?.serverName || ib.address}\n    network: ${ib.network}`
      );
    } else if (ib.protocol === 'vmess') {
      proxies.push(
        `  - name: "${name}"\n    type: vmess\n    server: ${ib.address}\n    port: ${ib.port}\n    uuid: ${client.uuid}\n    alterId: 0\n    cipher: auto\n    tls: ${ib.security === 'tls'}\n    network: ${ib.network}`
      );
    } else {
      proxies.push(
        `  - name: "${name}"\n    type: ss\n    server: ${ib.address}\n    port: ${ib.port}\n    cipher: ${ib.streamSettings.ssMethod || '2022-blake3-aes-128-gcm'}\n    password: "${client.password}"`
      );
    }
  }

  return `# ${subTitle}\nport: 7890\nallow-lan: false\nmode: rule\nproxies:\n${proxies.join('\n')}\nproxy-groups:\n  - name: AUTO\n    type: url-test\n    url: http://www.gstatic.com/generate_204\n    interval: 300\n    proxies:\n${names.map((n) => `      - "${n}"`).join('\n')}\nrules:\n  - GEOIP,LAN,DIRECT\n  - MATCH,AUTO\n`;
}
