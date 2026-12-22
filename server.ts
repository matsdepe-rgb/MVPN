import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  MeasureMethod,
  PingStatus,
  ProtocolType,
  ScanStatus,
  VpnServerDetails,
  VpnServerSummary,
} from './src/types/vpn.ts';
import {
  buildGateShiftCSharpSource,
  buildGateShiftExeBuilderCmd,
} from './windows/GateShiftApp.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const VPNGATE_API_URL = 'https://www.vpngate.net/api/iphone/';
const BACKUP_CSV_URL = 'https://raw.githubusercontent.com/GeorgeXie2333/vpngate-list-mirror/main/data/vpngate.csv';
const BACKUP_POOL_BASE_URL = 'https://cdn.jsdelivr.net/gh/GeorgeXie2333/vpngate-list-mirror@latest/';
const BACKUP_POOL_URL = `${BACKUP_POOL_BASE_URL}pool/servers.json`;
const BACKUP_CONFIG_PATH_RE = /^pool\/configs\/[a-f0-9]{64}\.json$/;
const REFRESH_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes background refresh
const PROBE_CONCURRENCY = 12;
const PROBE_TIMEOUT_MS = 2200;
const MANUAL_REFRESH_COOLDOWN_MS = 15_000;
const SINGLE_PING_COOLDOWN_MS = 2_000;
const MAX_STORED_SERVERS = 140;
const MAX_BACKUP_SERVERS = 60;

interface StoredServer extends VpnServerSummary {
  rawConfig: string;
  cipher: string;
  auth: string;
  devType: string;
  remoteHost: string;
  sanitizedConfig: string;
  removedDirectivesCount: number;
  fileName: string;
  source: 'vpngate' | 'backup';
  verifiedHttps: boolean;
  backupConfigPath?: string;
}

const BLOCKED_OVPN_DIRECTIVES = new Set([
  'up',
  'down',
  'route-up',
  'route-pre-down',
  'ipchange',
  'client-connect',
  'client-disconnect',
  'plugin',
  'script-security',
  'tls-verify',
  'auth-user-pass-verify',
  'learn-address',
  'setenv',
  'setenv-safe',
  'management',
  'management-client',
  'log',
  'log-append',
  'writepid',
  'daemon',
  'chroot',
  'user',
  'group',
  'cd',
  'config',
  'askpass',
  'tmp-dir',
]);

let serverList: StoredServer[] = [];
let serverMap = new Map<string, StoredServer>();
let lastManualRefreshAt = 0;
let lastSinglePingMap = new Map<string, number>();
let activeSweepToken = 0;
let refreshTimer: NodeJS.Timeout | null = null;

const scanStatus: ScanStatus = {
  state: 'idle',
  totalServers: 0,
  probedCount: 0,
  liveCount: 0,
  timeoutCount: 0,
  lastFetchedAt: null,
  lastSweepCompletedAt: null,
  nextRefreshAt: null,
  errorMessage: null,
  refreshIntervalSec: REFRESH_INTERVAL_MS / 1000,
  sourceUrl: 'vpngate.net/api/iphone/',
};

function isPublicIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    if (n < 0 || n > 255) return false;
    nums.push(n);
  }
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return false; // Unspecified, Private, Loopback
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  if (a === 169 && b === 254) return false; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false; // Private
  if (a === 192 && b === 168) return false; // Private
  if (a === 192 && b === 0 && (nums[2] === 0 || nums[2] === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false; // Benchmarking
  if (a === 198 && b === 51 && nums[2] === 100) return false;
  if (a === 203 && b === 0 && nums[2] === 113) return false;
  if (a >= 224) return false; // Multicast & reserved
  return true;
}

function sanitizeFileSegment(value: string, fallback = 'server'): string {
  const cleaned = value.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return (cleaned || fallback).slice(0, 48);
}

function sanitizeDisplayText(value: string, maxLen = 120): string {
  return value.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim().slice(0, maxLen);
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

interface ParsedOvpnMeta {
  protocol: ProtocolType;
  port: number;
  remoteHost: string;
  cipher: string;
  auth: string;
  devType: string;
  sanitizedConfig: string;
  removedDirectivesCount: number;
}

function parseAndSanitizeOvpn(rawConfig: string, fallbackIp: string): ParsedOvpnMeta {
  let protocol: ProtocolType = 'tcp';
  let port = 443;
  let remoteHost = fallbackIp;
  let cipher = 'AES-128-CBC';
  let auth = 'SHA1';
  let devType = 'tun';
  let removedDirectivesCount = 0;

  const lines = rawConfig.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const safeLines: string[] = [];
  let inBlock = false;
  let blockTag = '';
  let hasDataCiphers = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('<') && trimmed.endsWith('>') && !trimmed.startsWith('</')) {
      const tag = trimmed.slice(1, -1).toLowerCase();
      if (tag === 'ca' || tag === 'cert' || tag === 'key' || tag === 'tls-auth' || tag === 'tls-crypt') {
        inBlock = true;
        blockTag = tag;
        safeLines.push(rawLine);
      } else {
        removedDirectivesCount++;
        inBlock = true;
        blockTag = `drop:${tag}`;
      }
      continue;
    }

    if (trimmed.startsWith('</') && trimmed.endsWith('>')) {
      const endTag = trimmed.slice(2, -1).toLowerCase();
      if (inBlock && blockTag === endTag) {
        safeLines.push(rawLine);
      }
      inBlock = false;
      blockTag = '';
      continue;
    }

    if (inBlock) {
      if (!blockTag.startsWith('drop:')) {
        safeLines.push(rawLine);
      }
      continue;
    }

    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) {
      safeLines.push(rawLine);
      continue;
    }

    const parts = trimmed.split(/\s+/);
    const directive = parts[0].toLowerCase();

    if (BLOCKED_OVPN_DIRECTIVES.has(directive)) {
      removedDirectivesCount++;
      safeLines.push(`# [Removed for safety: ${directive}]`);
      continue;
    }

    if (directive === 'proto' && parts[1]) {
      const p = parts[1].toLowerCase();
      if (p.startsWith('udp')) protocol = 'udp';
      else protocol = 'tcp';
    } else if (directive === 'remote' && parts[1]) {
      const parsedPort = Number(parts[2]);
      if (Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535) {
        port = parsedPort;
      }
      // Force direct public IPv4 connection so blocked hostnames/URLs (e.g. *.opengw.net) never fail DNS
      const protoSuffix = parts[3] && /^(tcp|tcp-client|udp|tcp4|udp4|tcp6|udp6)$/i.test(parts[3])
        ? ` ${parts[3].toLowerCase()}`
        : '';
      remoteHost = fallbackIp;
      safeLines.push(`remote ${fallbackIp} ${port}${protoSuffix}`);
      continue;
    } else if (
      directive === 'block-outside-dns' ||
      directive === 'register-dns' ||
      directive === 'route-method' ||
      directive === 'resolv-retry' ||
      directive === 'mssfix' ||
      directive === 'tun-mtu' ||
      directive === 'data-ciphers' ||
      directive === 'data-ciphers-fallback' ||
      directive === 'tls-cipher' ||
      directive === 'tls-cert-profile' ||
      directive === 'compat-mode' ||
      directive === 'connect-timeout' ||
      directive === 'connect-retry' ||
      directive === 'ping' ||
      directive === 'ping-restart' ||
      directive === 'ping-timer-rem' ||
      directive === 'persist-key'
    ) {
      // Managed explicitly in buildExportConfig so Windows 11 routing, MTU, TLS, and DNS stay reliable
      continue;
    } else if (directive === 'cipher' && parts[1]) {
      cipher = sanitizeDisplayText(parts[1], 32);
    } else if (directive === 'auth' && parts[1]) {
      auth = sanitizeDisplayText(parts[1], 32);
    } else if (directive === 'dev' && parts[1]) {
      devType = sanitizeDisplayText(parts[1], 16);
    }

    safeLines.push(rawLine);
  }

  void hasDataCiphers;

  return {
    protocol,
    port,
    remoteHost,
    cipher,
    auth,
    devType,
    sanitizedConfig: safeLines.join('\r\n'),
    removedDirectivesCount,
  };
}

function buildExportConfig(server: StoredServer, dnsGuard: boolean): string {
  const hasRedirectGateway = /^redirect-gateway\b/im.test(server.sanitizedConfig);
  const lines = [
    `# MVPN Profile — ${sanitizeDisplayText(server.countryLong, 48)} (${sanitizeDisplayText(server.hostName, 48)})`,
    `# Source: VPN Gate public academic relay network`,
    `# Direct IP Endpoint: ${server.ip}:${server.port} (${server.protocol.toUpperCase()})`,
    '',
    server.sanitizedConfig,
    '',
    '# Full-tunnel IPv4 routing, MTU clamping, OpenVPN 2.6 compatibility & fallback DNS',
    ...(hasRedirectGateway ? [] : ['redirect-gateway def1 bypass-dhcp']),
    'route-delay 2',
    'resolv-retry 10',
    'connect-timeout 12',
    'connect-retry 2 5',
    'ping 15',
    'ping-restart 60',
    'ping-timer-rem',
    'tun-mtu 1500',
    'mssfix 1360',
    'ignore-unknown-option block-ipv6 data-ciphers data-ciphers-fallback tls-cipher tls-cert-profile compat-mode',
    'block-ipv6',
    'pull-filter ignore "block-outside-dns"',
    'dhcp-option DNS 1.1.1.1',
    'dhcp-option DNS 8.8.8.8',
    'compat-mode 2.4.0',
    'data-ciphers AES-128-CBC:AES-256-GCM:AES-128-GCM:CHACHA20-POLY1305:AES-256-CBC',
    'data-ciphers-fallback AES-128-CBC',
    'tls-cipher DEFAULT:@SECLEVEL=0',
    'tls-cert-profile insecure',
  ];
  if (dnsGuard) {
    lines.push('# Optional strict DNS guard (uses verified public resolvers above)');
    lines.push('block-outside-dns');
  }
  return lines.join('\r\n') + '\r\n';
}

function computeRankScore(s: {
  pingStatus: PingStatus;
  measureMethod?: MeasureMethod;
  effectivePingMs: number | null;
  speedMbps: number;
  score: number;
}): number {
  const speedBonus = Math.min(s.speedMbps * 0.06, 24);
  if (s.pingStatus === 'live' && s.effectivePingMs !== null) {
    // Tier 0a: verified direct TCP OpenVPN port; Tier 0b: UDP relay where only port 443 responded
    const udpOffset = s.measureMethod === 'tcp-443' ? 500 : 0;
    return Math.round((udpOffset + Math.max(0, s.effectivePingMs - speedBonus)) * 10) / 10;
  }
  if (s.pingStatus === 'reported' && s.effectivePingMs !== null) {
    // Tier 1: unverified relay estimates placed strictly after verified live replies
    return Math.round((10_000 + Math.max(0, s.effectivePingMs - speedBonus)) * 10) / 10;
  }
  if (s.pingStatus === 'pending') {
    // Tier 2: still queued to be probed
    const ping = s.effectivePingMs ?? 500;
    return Math.round((50_000 + ping) * 10) / 10;
  }
  // Tier 3: timed-out / unreachable relays at the bottom
  return Math.round((100_000 - Math.min(s.speedMbps, 1000)) * 10) / 10;
}

function sortServerList(): void {
  for (const s of serverList) {
    s.rankScore = computeRankScore(s);
  }
  serverList.sort((a, b) => {
    if (a.rankScore !== b.rankScore) return a.rankScore - b.rankScore;
    if (b.speedMbps !== a.speedMbps) return b.speedMbps - a.speedMbps;
    return b.score - a.score;
  });
}

function toSummary(s: StoredServer): VpnServerSummary {
  return {
    id: s.id,
    hostName: s.hostName,
    ip: s.ip,
    countryLong: s.countryLong,
    countryShort: s.countryShort,
    score: s.score,
    reportedPingMs: s.reportedPingMs,
    measuredPingMs: s.measuredPingMs,
    effectivePingMs: s.effectivePingMs,
    pingStatus: s.pingStatus,
    measureMethod: s.measureMethod,
    lastPingedAt: s.lastPingedAt,
    speedBps: s.speedBps,
    speedMbps: s.speedMbps,
    numVpnSessions: s.numVpnSessions,
    uptimeMs: s.uptimeMs,
    totalUsers: s.totalUsers,
    totalTrafficBytes: s.totalTrafficBytes,
    logType: s.logType,
    operator: s.operator,
    message: s.message,
    protocol: s.protocol,
    port: s.port,
    rankScore: s.rankScore,
    source: s.source,
    verifiedHttps: s.verifiedHttps,
  };
}

function tcpProbe(ip: string, port: number, timeoutMs = PROBE_TIMEOUT_MS): Promise<number | null> {
  return new Promise((resolve) => {
    if (!isPublicIpv4(ip) || !Number.isInteger(port) || port < 1 || port > 65535) {
      resolve(null);
      return;
    }

    const socket = new net.Socket();
    let settled = false;
    const start = process.hrtime.bigint();

    const finish = (rttMs: number | null) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      resolve(rttMs);
    };

    socket.setTimeout(timeoutMs);

    socket.once('connect', () => {
      const elapsedNs = process.hrtime.bigint() - start;
      const ms = Math.max(1, Math.round(Number(elapsedNs) / 1_000_000));
      finish(ms);
    });

    socket.once('timeout', () => finish(null));
    socket.once('error', () => finish(null));

    try {
      socket.connect(port, ip);
    } catch {
      finish(null);
    }
  });
}

async function probeSingleServer(server: StoredServer): Promise<void> {
  const checkedAt = new Date().toISOString();

  if (server.protocol === 'tcp') {
    const rtt = await tcpProbe(server.ip, server.port);
    if (rtt !== null) {
      server.measuredPingMs = rtt;
      server.effectivePingMs = rtt;
      server.pingStatus = 'live';
      server.measureMethod = 'tcp-ovpn';
      server.lastPingedAt = checkedAt;
      server.rankScore = computeRankScore(server);
      return;
    }
  } else {
    // For UDP relays, probe HTTPS/SSTP port 443 on the same validated SoftEther host for true RTT
    const rtt443 = await tcpProbe(server.ip, 443);
    if (rtt443 !== null) {
      server.measuredPingMs = rtt443;
      server.effectivePingMs = rtt443;
      server.pingStatus = 'live';
      server.measureMethod = 'tcp-443';
      server.lastPingedAt = checkedAt;
      server.rankScore = computeRankScore(server);
      return;
    }
  }

  // Fallback: if probe fails on UDP/filtered host, keep VPN Gate reported ping clearly flagged
  if (server.reportedPingMs !== null && server.reportedPingMs > 0) {
    server.measuredPingMs = null;
    server.effectivePingMs = server.reportedPingMs;
    server.pingStatus = 'reported';
    server.measureMethod = 'reported';
  } else {
    server.measuredPingMs = null;
    server.effectivePingMs = null;
    server.pingStatus = 'timeout';
    server.measureMethod = 'timeout';
  }
  server.lastPingedAt = checkedAt;
  server.rankScore = computeRankScore(server);
}

async function runProbeSweep(targets: StoredServer[], sweepToken: number): Promise<void> {
  scanStatus.state = 'probing';
  scanStatus.totalServers = targets.length;
  scanStatus.probedCount = 0;
  scanStatus.liveCount = 0;
  scanStatus.timeoutCount = 0;

  let cursor = 0;

  const worker = async () => {
    while (cursor < targets.length) {
      if (sweepToken !== activeSweepToken) return;
      const idx = cursor++;
      const srv = targets[idx];
      if (!srv) continue;

      await probeSingleServer(srv);
      if (sweepToken !== activeSweepToken) return;

      scanStatus.probedCount++;
      if (srv.pingStatus === 'live') scanStatus.liveCount++;
      else if (srv.pingStatus === 'timeout') scanStatus.timeoutCount++;

      // Re-sort periodically while probing so fastest locations bubble up live in the UI
      if (scanStatus.probedCount % 6 === 0 || scanStatus.probedCount === targets.length) {
        sortServerList();
      }
    }
  };

  const workers = Array.from({ length: Math.min(PROBE_CONCURRENCY, targets.length) }, () => worker());
  await Promise.all(workers);

  if (sweepToken !== activeSweepToken) return;

  sortServerList();
  scanStatus.state = 'idle';
  scanStatus.lastSweepCompletedAt = new Date().toISOString();
}

async function fetchTextWithTimeout(url: string, timeoutMs: number): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'MVPN-Server/1.4',
        Accept: 'application/json,text/plain,*/*',
      },
    });
    if (!response.ok) {
      throw new Error(`Upstream responded with HTTP ${response.status}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

interface BackupPoolServer {
  hostname?: string;
  ip?: string;
  country_name?: string;
  country_code?: string;
  score?: number;
  ping_ms?: number;
  speed_bps?: number;
  num_vpn_sessions?: number;
  config?: { path?: string };
  probe_targets?: Array<{ ip?: string; port?: number }>;
  vpn_probe?: {
    status?: string;
    protocol?: string;
    connect_ms?: number;
    https_ms?: number;
    last_success_at?: string;
  };
}

async function ensureBackupConfigLoaded(srv: StoredServer): Promise<boolean> {
  if (srv.sanitizedConfig) return true;
  if (!srv.backupConfigPath || !BACKUP_CONFIG_PATH_RE.test(srv.backupConfigPath)) return false;
  try {
    const rawJson = await fetchTextWithTimeout(BACKUP_POOL_BASE_URL + srv.backupConfigPath, 12_000);
    const parsed = JSON.parse(rawJson) as { openvpn_config_base64?: string };
    const b64 = (parsed.openvpn_config_base64 || '').trim();
    if (!b64) return false;
    const rawConfig = Buffer.from(b64, 'base64').toString('utf8');
    if (!rawConfig.includes('remote ') || !rawConfig.includes('<ca>')) return false;
    const meta = parseAndSanitizeOvpn(rawConfig, srv.ip);
    srv.rawConfig = rawConfig;
    srv.sanitizedConfig = meta.sanitizedConfig;
    srv.removedDirectivesCount = meta.removedDirectivesCount;
    srv.cipher = meta.cipher;
    srv.auth = meta.auth;
    srv.devType = meta.devType;
    srv.remoteHost = srv.ip;
    if (meta.port >= 1 && meta.port <= 65535) srv.port = meta.port;
    return true;
  } catch {
    return false;
  }
}

async function fetchVerifiedBackupRelays(existingEndpoints: Set<string>): Promise<StoredServer[]> {
  try {
    const text = await fetchTextWithTimeout(BACKUP_POOL_URL, 16_000);
    const json = JSON.parse(text) as { servers?: BackupPoolServer[] };
    const candidates = (json.servers || [])
      .filter((s) => {
        if (!s || !s.ip || !isPublicIpv4(s.ip)) return false;
        if (!s.vpn_probe || s.vpn_probe.status !== 'verified' || s.vpn_probe.protocol !== 'tcp') return false;
        if (!s.config?.path || !BACKUP_CONFIG_PATH_RE.test(s.config.path)) return false;
        const port = Number(s.probe_targets?.[0]?.port || 443);
        if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
        return !existingEndpoints.has(`${s.ip}:${port}:tcp`);
      })
      .sort((a, b) => {
        const aTime = Date.parse(a.vpn_probe?.last_success_at || '') || 0;
        const bTime = Date.parse(b.vpn_probe?.last_success_at || '') || 0;
        if (bTime !== aTime) return bTime - aTime;
        return (a.vpn_probe?.https_ms ?? 99999) - (b.vpn_probe?.https_ms ?? 99999);
      })
      .slice(0, MAX_BACKUP_SERVERS);

    const out: StoredServer[] = [];
    for (const s of candidates) {
      const ip = String(s.ip).trim();
      const port = Number(s.probe_targets?.[0]?.port || 443);
      const hostName = sanitizeDisplayText(s.hostname || ip, 64);
      const countryLong = sanitizeDisplayText(s.country_name || 'Unknown', 64);
      const countryShort = String(s.country_code || 'XX').replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 2) || 'XX';
      const reportedPingMs =
        typeof s.ping_ms === 'number' && Number.isFinite(s.ping_ms) && s.ping_ms > 0 && s.ping_ms < 10_000
          ? Math.round(s.ping_ms)
          : null;
      const speedBps = Math.max(0, Number(s.speed_bps) || 0);
      const speedMbps = Math.round((speedBps / 1_000_000) * 10) / 10;
      const id = crypto
        .createHash('sha256')
        .update(`backup|${hostName}|${ip}|${port}|tcp`)
        .digest('hex')
        .slice(0, 14);
      const safeFile = `mvpn-b-${sanitizeFileSegment(countryShort, 'xx')}-${sanitizeFileSegment(ip, 'relay')}-tcp-${port}.ovpn`;

      existingEndpoints.add(`${ip}:${port}:tcp`);
      const entry: StoredServer = {
        id,
        hostName,
        ip,
        countryLong,
        countryShort,
        score: Math.max(0, Number(s.score) || 0),
        reportedPingMs,
        measuredPingMs: null,
        effectivePingMs: reportedPingMs,
        pingStatus: 'pending',
        measureMethod: 'pending',
        lastPingedAt: null,
        speedBps,
        speedMbps,
        numVpnSessions: Math.max(0, Number(s.num_vpn_sessions) || 0),
        uptimeMs: 0,
        totalUsers: 0,
        totalTrafficBytes: 0,
        logType: '2weeks',
        operator: 'Verified Backup Pool',
        message: 'Verified TCP OpenVPN + HTTPS',
        protocol: 'tcp',
        port,
        rankScore: 0,
        rawConfig: '',
        cipher: 'AES-128-CBC',
        auth: 'SHA1',
        devType: 'tun',
        remoteHost: ip,
        sanitizedConfig: '',
        removedDirectivesCount: 0,
        fileName: safeFile,
        source: 'backup',
        verifiedHttps: true,
        backupConfigPath: s.config?.path,
      };
      entry.rankScore = computeRankScore(entry);
      out.push(entry);
    }
    return out;
  } catch {
    return [];
  }
}

async function fetchAndProbeVpnGate(): Promise<void> {
  const sweepToken = ++activeSweepToken;
  scanStatus.state = 'fetching';
  scanStatus.errorMessage = null;
  scanStatus.nextRefreshAt = new Date(Date.now() + REFRESH_INTERVAL_MS).toISOString();

  try {
    let text = '';
    let usedCsvFallback = false;
    try {
      text = await fetchTextWithTimeout(VPNGATE_API_URL, 18_000);
    } catch {
      text = await fetchTextWithTimeout(BACKUP_CSV_URL, 18_000);
      usedCsvFallback = true;
    }

    const lines = text.split(/\r?\n/);
    const parsed: StoredServer[] = [];
    const seenIds = new Set<string>();
    const seenEndpoints = new Set<string>();

    for (const line of lines) {
      if (!line || line.startsWith('*') || line.startsWith('#')) continue;
      const cols = parseCsvLine(line);
      if (cols.length < 15) continue;

      const hostName = sanitizeDisplayText(cols[0] || '', 64);
      const ip = (cols[1] || '').trim();
      const base64Config = (cols[14] || '').trim();

      if (!ip || !isPublicIpv4(ip) || !base64Config) continue;

      let rawConfig = '';
      try {
        rawConfig = Buffer.from(base64Config, 'base64').toString('utf8');
      } catch {
        continue;
      }

      if (!rawConfig.includes('remote ') || !rawConfig.includes('<ca>')) continue;

      const meta = parseAndSanitizeOvpn(rawConfig, ip);
      const countryLong = sanitizeDisplayText(cols[5] || 'Unknown', 64);
      const countryShort = (cols[6] || 'XX').replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 2) || 'XX';
      const reportedPingNum = Number(cols[3]);
      const reportedPingMs =
        Number.isFinite(reportedPingNum) && reportedPingNum > 0 && reportedPingNum < 10_000
          ? Math.round(reportedPingNum)
          : null;
      const speedBps = Math.max(0, Number(cols[4]) || 0);
      const speedMbps = Math.round((speedBps / 1_000_000) * 10) / 10;
      const score = Math.max(0, Number(cols[2]) || 0);
      const numVpnSessions = Math.max(0, Number(cols[7]) || 0);
      const uptimeMs = Math.max(0, Number(cols[8]) || 0);
      const totalUsers = Math.max(0, Number(cols[9]) || 0);
      const totalTrafficBytes = Math.max(0, Number(cols[10]) || 0);
      const logType = sanitizeDisplayText(cols[11] || '2weeks', 24);
      const operator = sanitizeDisplayText(cols[12] || 'Volunteer Operator', 80);
      const message = sanitizeDisplayText(cols[13] || '', 140);

      // Deterministic opaque ID derived from endpoint
      const id = crypto
        .createHash('sha256')
        .update(`${hostName}|${ip}|${meta.port}|${meta.protocol}`)
        .digest('hex')
        .slice(0, 14);

      if (seenIds.has(id)) continue;
      seenIds.add(id);
      seenEndpoints.add(`${ip}:${meta.port}:${meta.protocol}`);

      const previous = serverMap.get(id);
      const safeFile = `vpngate-${sanitizeFileSegment(countryShort, 'xx')}-${sanitizeFileSegment(hostName, ip)}-${meta.protocol}-${meta.port}.ovpn`;

      const entry: StoredServer = {
        id,
        hostName: hostName || ip,
        ip,
        countryLong,
        countryShort,
        score,
        reportedPingMs,
        measuredPingMs: previous?.measuredPingMs ?? null,
        effectivePingMs: previous?.effectivePingMs ?? reportedPingMs,
        pingStatus: previous?.pingStatus ?? 'pending',
        measureMethod: previous?.measureMethod ?? 'pending',
        lastPingedAt: previous?.lastPingedAt ?? null,
        speedBps,
        speedMbps,
        numVpnSessions,
        uptimeMs,
        totalUsers,
        totalTrafficBytes,
        logType,
        operator,
        message,
        protocol: meta.protocol,
        port: meta.port,
        rankScore: 0,
        rawConfig,
        cipher: meta.cipher,
        auth: meta.auth,
        devType: meta.devType,
        remoteHost: meta.remoteHost,
        sanitizedConfig: meta.sanitizedConfig,
        removedDirectivesCount: meta.removedDirectivesCount,
        fileName: safeFile,
        source: usedCsvFallback ? 'backup' : 'vpngate',
        verifiedHttps: false,
      };

      entry.rankScore = computeRankScore(entry);
      parsed.push(entry);
      if (parsed.length >= MAX_STORED_SERVERS) break;
    }

    // Merge verified TCP OpenVPN backup pool relays (raw IPv4, HTTPS-tested)
    const backupRelays = await fetchVerifiedBackupRelays(seenEndpoints);
    for (const br of backupRelays) {
      if (!seenIds.has(br.id)) {
        seenIds.add(br.id);
        parsed.push(br);
      }
    }

    if (sweepToken !== activeSweepToken) return;

    if (parsed.length === 0) {
      throw new Error('No valid OpenVPN relays were returned by VPN Gate or the backup pool.');
    }

    serverList = parsed;
    serverMap = new Map(parsed.map((s) => [s.id, s]));
    sortServerList();

    scanStatus.sourceUrl = backupRelays.length > 0
      ? 'VPN Gate + Verified Backup Pool'
      : (usedCsvFallback ? 'Backup CSV Mirror' : 'vpngate.net/api/iphone/');
    scanStatus.lastFetchedAt = new Date().toISOString();
    scanStatus.totalServers = serverList.length;

    await runProbeSweep(serverList, sweepToken);
  } catch (err) {
    if (sweepToken !== activeSweepToken) return;
    scanStatus.state = 'error';
    scanStatus.errorMessage =
      err instanceof Error ? err.message : 'Unable to reach VPN Gate or backup pool right now.';
  }
}

function buildWindowsCmdLauncher(server: StoredServer, dnsGuard: boolean): string {
  const ovpnContent = buildExportConfig(server, dnsGuard);
  const ovpnBase64 = Buffer.from(ovpnContent, 'utf8').toString('base64');
  const safeFile = sanitizeFileSegment(server.fileName.replace(/\.ovpn$/i, ''), 'vpngate') + '.ovpn';
  const safeLabel = sanitizeDisplayText(`${server.countryLong} (${server.hostName})`, 60).replace(/[%^&|<>!"]/g, '');
  const safeProto = server.protocol.toUpperCase();

  // Chunk base64 into 76-char lines (strictly [A-Za-z0-9+/=]) so cmd.exe never hits the 8191-char line limit
  const b64Chunks: string[] = [];
  for (let i = 0; i < ovpnBase64.length; i += 76) {
    b64Chunks.push(`>>"%B64_PATH%" echo ${ovpnBase64.slice(i, i + 76)}`);
  }

  const lines = [
    '@echo off',
    'setlocal EnableExtensions',
    `title GateShift VPN - ${safeLabel}`,
    'echo.',
    'echo   GateShift VPN - One-Tap OpenVPN Launcher',
    `echo   Target: ${safeLabel} [${safeProto} ${server.port}]`,
    'echo.',
    'set "CFG_DIR=%LOCALAPPDATA%\\GateShiftVPN\\profiles"',
    'if not exist "%CFG_DIR%" mkdir "%CFG_DIR%"',
    `set "CFG_PATH=%CFG_DIR%\\${safeFile}"`,
    'set "B64_PATH=%CFG_PATH%.b64"',
    'if exist "%B64_PATH%" del /Q "%B64_PATH%" >nul 2>&1',
    ...b64Chunks,
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$b = ([IO.File]::ReadAllText($env:B64_PATH) -replace \'\\s\',\'\'); [IO.File]::WriteAllBytes($env:CFG_PATH, [Convert]::FromBase64String($b)); Remove-Item -Force $env:B64_PATH -ErrorAction SilentlyContinue"',
    'if not exist "%CFG_PATH%" (',
    '  echo   [ERROR] Could not write OpenVPN profile.',
    '  pause',
    '  exit /b 1',
    ')',
    'set "OVPN_CONNECT=%ProgramFiles%\\OpenVPN Connect\\OpenVPNConnect.exe"',
    'set "OVPN_GUI=%ProgramFiles%\\OpenVPN\\bin\\openvpn-gui.exe"',
    'set "OVPN_BIN=%ProgramFiles%\\OpenVPN\\bin\\openvpn.exe"',
    'if exist "%OVPN_CONNECT%" (',
    '  echo   Launching OpenVPN Connect...',
    '  start "" "%OVPN_CONNECT%" --import-profile="%CFG_PATH%"',
    '  exit /b 0',
    ')',
    'if exist "%OVPN_GUI%" (',
    '  echo   Importing into OpenVPN GUI and connecting...',
    '  set "GUI_DIR=%USERPROFILE%\\OpenVPN\\config"',
    '  if not exist "%GUI_DIR%" mkdir "%GUI_DIR%"',
    `  copy /Y "%CFG_PATH%" "%GUI_DIR%\\${safeFile}" >nul`,
    `  start "" "%OVPN_GUI%" --connect "${safeFile}"`,
    '  exit /b 0',
    ')',
    'if exist "%OVPN_BIN%" (',
    '  echo   Starting OpenVPN tunnel (requires Administrator)...',
    '  "%OVPN_BIN%" --config "%CFG_PATH%"',
    '  exit /b 0',
    ')',
    'echo   Opening profile with your default OpenVPN handler...',
    'start "" "%CFG_PATH%"',
    'echo.',
    'echo   If Windows asks which app to use, install OpenVPN Connect from https://openvpn.net/client/',
    'pause',
  ];

  return lines.join('\r\n') + '\r\n';
}

function buildWindowsCompanionPs1(): string {
  return [
    '# GateShift VPN — Windows 11 Local Auto-Pinger & One-Tap OpenVPN Launcher',
    '# Fetches live VPN Gate configs directly from your Windows 11 PC,',
    '# pings every relay from YOUR connection, sorts fastest-first,',
    '# and connects via OpenVPN Connect or OpenVPN GUI in one step.',
    '',
    '$ErrorActionPreference = "Stop"',
    '$ProgressPreference = "SilentlyContinue"',
    '$ProfileDir = Join-Path $env:LOCALAPPDATA "GateShiftVPN\\profiles"',
    'New-Item -ItemType Directory -Force -Path $ProfileDir | Out-Null',
    '',
    '$Blocked = @("up","down","route-up","route-pre-down","ipchange","client-connect","client-disconnect","plugin","script-security","tls-verify","auth-user-pass-verify","learn-address","setenv","setenv-safe","management","log","log-append","writepid","daemon","chroot","user","group","cd","config")',
    '',
    'Write-Host ""',
    'Write-Host "  GateShift VPN — Windows 11 Companion" -ForegroundColor Cyan',
    'Write-Host "  Fetching live VPN Gate relays..." -ForegroundColor Gray',
    '',
    '$raw = Invoke-RestMethod -Uri "https://www.vpngate.net/api/iphone/" -TimeoutSec 20',
    '$lines = $raw -split "`r?`n" | Where-Object { $_ -and -not $_.StartsWith("*") -and -not $_.StartsWith("#") }',
    '$servers = @()',
    '',
    'foreach ($line in $lines | Select-Object -First 80) {',
    '  $cols = $line -split ","',
    '  if ($cols.Count -lt 15) { continue }',
    '  $ip = $cols[1].Trim()',
    '  if ($ip -notmatch "^\\d{1,3}(\\.\\d{1,3}){3}$") { continue }',
    '  $b64 = $cols[14].Trim()',
    '  if (-not $b64) { continue }',
    '  try {',
    '    $ovpn = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64))',
    '  } catch { continue }',
    '  $proto = if ($ovpn -match "proto\\s+udp") { "udp" } else { "tcp" }',
    '  $port = if ($ovpn -match "remote\\s+[\\w\\.\\-]+\\s+(\\d+)") { [int]$Matches[1] } else { 443 }',
    '  $speedMbps = [Math]::Round(([double]$cols[4]) / 1000000, 1)',
    '  $servers += [PSCustomObject]@{',
    '    Host = $cols[0]; IP = $ip; Country = $cols[5]; Code = $cols[6];',
    '    ReportedPing = [int]$cols[3]; SpeedMbps = $speedMbps; Sessions = [int]$cols[7];',
    '    Proto = $proto; Port = $port; Ovpn = $ovpn; PingMs = 9999',
    '  }',
    '}',
    '',
    'Write-Host "  Measuring live TCP latency to $($servers.Count) relays from your PC..." -ForegroundColor Gray',
    '$probePort = { param($s) $p = if ($s.Proto -eq "tcp") { $s.Port } else { 443 }; $c = New-Object Net.Sockets.TcpClient; $sw = [Diagnostics.Stopwatch]::StartNew(); try { $ar = $c.BeginConnect($s.IP, $p, $null, $null); if ($ar.AsyncWaitHandle.WaitOne(1600, $false) -and $c.Connected) { $sw.Stop(); return [int][Math]::Max(1, $sw.ElapsedMilliseconds) } } catch {} finally { $c.Close() }; return 9999 }',
    '',
    '$idx = 0',
    'foreach ($s in $servers) {',
    '  $idx++',
    '  $s.PingMs = & $probePort $s',
    '  Write-Progress -Activity "Pinging VPN Gate relays" -Status "$idx / $($servers.Count) — $($s.Country) ($($s.IP))" -PercentComplete (($idx / $servers.Count) * 100)',
    '}',
    'Write-Progress -Activity "Pinging VPN Gate relays" -Completed',
    '',
    '$sorted = $servers | Sort-Object @{Expression={$_.PingMs}}, @{Expression={-$_.SpeedMbps}}',
    'Write-Host ""',
    'Write-Host "  Top 15 Fastest Locations From Your PC:" -ForegroundColor White',
    '$i = 1',
    'foreach ($s in ($sorted | Select-Object -First 15)) {',
    '  $pingLabel = if ($s.PingMs -lt 9999) { "$($s.PingMs) ms" } else { "timeout" }',
    '  Write-Host ("  [{0,2}] {1,-18} {2,8}  {3,6} Mbps  {4}/{5,-5} {6}" -f $i, $s.Country, $pingLabel, $s.SpeedMbps, $s.Proto.ToUpper(), $s.Port, $s.IP)',
    '  $i++',
    '}',
    '',
    'Write-Host ""',
    '$choice = Read-Host "  Enter number to connect (or press Enter for #1 fastest)"',
    'if (-not $choice) { $choice = "1" }',
    '$parsedChoice = 0',
    'if (-not [int]::TryParse($choice.Trim(), [ref]$parsedChoice) -or $parsedChoice -lt 1 -or $parsedChoice -gt $sorted.Count) {',
    '  Write-Host "  Invalid selection." -ForegroundColor Red; exit 1',
    '}',
    '$target = $sorted[$parsedChoice - 1]',
    '',
    '$safeLines = foreach ($ln in ($target.Ovpn -split "`r?`n")) {',
    '  $t = $ln.Trim()',
    '  $dir = if ($t) { ($t -split "\\s+")[0].ToLower() } else { "" }',
    '  if ($Blocked -contains $dir) { "# [Removed: $dir]" }',
    '  elseif ($dir -eq "remote") { "remote $($target.IP) $($target.Port)" }',
    '  elseif ($dir -eq "block-outside-dns" -or $dir -eq "register-dns" -or $dir -eq "route-method" -or $dir -eq "resolv-retry" -or $dir -eq "mssfix" -or $dir -eq "tun-mtu" -or $dir -eq "data-ciphers" -or $dir -eq "data-ciphers-fallback" -or $dir -eq "tls-cipher" -or $dir -eq "tls-cert-profile" -or $dir -eq "compat-mode" -or $dir -eq "connect-timeout" -or $dir -eq "connect-retry" -or $dir -eq "ping" -or $dir -eq "ping-restart" -or $dir -eq "ping-timer-rem" -or $dir -eq "persist-key") { "# [Managed below]" }',
    '  else { $ln }',
    '}',
    '$safeLines += ""',
    '$safeLines += "redirect-gateway def1 bypass-dhcp"',
    '$safeLines += "route-delay 2"',
    '$safeLines += "resolv-retry 10"',
    '$safeLines += "connect-timeout 12"',
    '$safeLines += "connect-retry 2 5"',
    '$safeLines += "ping 15"',
    '$safeLines += "ping-restart 60"',
    '$safeLines += "ping-timer-rem"',
    '$safeLines += "tun-mtu 1500"',
    '$safeLines += "mssfix 1360"',
    '$safeLines += "ignore-unknown-option block-ipv6 data-ciphers data-ciphers-fallback tls-cipher tls-cert-profile compat-mode"',
    '$safeLines += "block-ipv6"',
    '$safeLines += "pull-filter ignore `"block-outside-dns`""',
    '$safeLines += "dhcp-option DNS 1.1.1.1"',
    '$safeLines += "dhcp-option DNS 8.8.8.8"',
    '$safeLines += "compat-mode 2.4.0"',
    '$safeLines += "data-ciphers AES-128-CBC:AES-256-GCM:AES-128-GCM:CHACHA20-POLY1305:AES-256-CBC"',
    '$safeLines += "data-ciphers-fallback AES-128-CBC"',
    '$safeLines += "tls-cipher DEFAULT:@SECLEVEL=0"',
    '$safeLines += "tls-cert-profile insecure"',
    '',
    '$safeName = ("vpngate-" + $target.Code + "-" + $target.Host + "-" + $target.Proto + "-" + $target.Port).ToLower() -replace "[^a-z0-9._-]", "-"',
    '$cfgPath = Join-Path $ProfileDir "$safeName.ovpn"',
    '[IO.File]::WriteAllText($cfgPath, ($safeLines -join "`r`n"))',
    '',
    '$ovpnConnect = Join-Path $env:ProgramFiles "OpenVPN Connect\\OpenVPNConnect.exe"',
    '$ovpnGui = Join-Path $env:ProgramFiles "OpenVPN\\bin\\openvpn-gui.exe"',
    'if (Test-Path $ovpnConnect) {',
    '  Write-Host "  Launching OpenVPN Connect for $($target.Country)..." -ForegroundColor Cyan',
    '  Start-Process -FilePath $ovpnConnect -ArgumentList "--import-profile=`"$cfgPath`""',
    '} elseif (Test-Path $ovpnGui) {',
    '  $guiDir = Join-Path $env:USERPROFILE "OpenVPN\\config"',
    '  New-Item -ItemType Directory -Force -Path $guiDir | Out-Null',
    '  Copy-Item -Force $cfgPath (Join-Path $guiDir "$safeName.ovpn")',
    '  Write-Host "  Connecting via OpenVPN GUI to $($target.Country)..." -ForegroundColor Cyan',
    '  Start-Process -FilePath $ovpnGui -ArgumentList "--connect", "$safeName.ovpn"',
    '} else {',
    '  Write-Host "  Saved profile to: $cfgPath" -ForegroundColor Yellow',
    '  Start-Process -FilePath $cfgPath',
    '}',
    '',
  ].join('\r\n');
}

function buildProtocolRegistrarPs1(): string {
  return [
    '# GateShift VPN — Optional Windows 11 vpngate-ovpn:// Protocol Handler Installer',
    '# Registers a per-user custom URL handler (no admin needed) so clicking Connect',
    '# in your browser can download a sanitized .ovpn config and launch OpenVPN directly.',
    '',
    '$ErrorActionPreference = "Stop"',
    '$BaseDir = Join-Path $env:LOCALAPPDATA "GateShiftVPN"',
    'New-Item -ItemType Directory -Force -Path $BaseDir | Out-Null',
    '$HandlerPath = Join-Path $BaseDir "protocol-handler.ps1"',
    '',
    '$HandlerCode = @\'',
    'param([string]$Uri)',
    'if (-not $Uri -or -not $Uri.StartsWith("vpngate-ovpn://")) { exit 1 }',
    '$raw = $Uri.Substring("vpngate-ovpn://".Length).TrimEnd("/")',
    'try { $target = [Uri]::new([Uri]::UnescapeDataString($raw)) } catch { exit 1 }',
    'if ($target.Scheme -ne "https" -and $target.Scheme -ne "http") { exit 1 }',
    'if ($target.AbsolutePath -notmatch "^/api/servers/[a-f0-9]{14}/ovpn$") { exit 1 }',
    '$cfgDir = Join-Path $env:LOCALAPPDATA "GateShiftVPN\\profiles"',
    'New-Item -ItemType Directory -Force -Path $cfgDir | Out-Null',
    '$cfgPath = Join-Path $cfgDir "gateshift-active.ovpn"',
    'Invoke-WebRequest -Uri $target.AbsoluteUri -OutFile $cfgPath -UseBasicParsing -TimeoutSec 15',
    '$oc = Join-Path $env:ProgramFiles "OpenVPN Connect\\OpenVPNConnect.exe"',
    '$og = Join-Path $env:ProgramFiles "OpenVPN\\bin\\openvpn-gui.exe"',
    'if (Test-Path $oc) {',
    '  Start-Process -FilePath $oc -ArgumentList "--import-profile=`"$cfgPath`""',
    '} elseif (Test-Path $og) {',
    '  $gd = Join-Path $env:USERPROFILE "OpenVPN\\config"',
    '  New-Item -ItemType Directory -Force -Path $gd | Out-Null',
    '  Copy-Item -Force $cfgPath (Join-Path $gd "gateshift-active.ovpn")',
    '  Start-Process -FilePath $og -ArgumentList "--connect", "gateshift-active.ovpn"',
    '} else {',
    '  Start-Process -FilePath $cfgPath',
    '}',
    '\'@',
    '',
    'Set-Content -Path $HandlerPath -Value $HandlerCode -Encoding UTF8',
    '$RegRoot = "HKCU:\\Software\\Classes\\vpngate-ovpn"',
    'New-Item -Path "$RegRoot\\shell\\open\\command" -Force | Out-Null',
    'Set-ItemProperty -Path $RegRoot -Name "(Default)" -Value "URL:GateShift OpenVPN Protocol"',
    'Set-ItemProperty -Path $RegRoot -Name "URL Protocol" -Value ""',
    '$cmd = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$HandlerPath`" `"%1`""',
    'Set-ItemProperty -Path "$RegRoot\\shell\\open\\command" -Name "(Default)" -Value $cmd',
    '',
    'Write-Host "Registered vpngate-ovpn:// for the current Windows 11 user." -ForegroundColor Green',
    'Write-Host "You can now select OpenVPN protocol URI in GateShift VPN Settings." -ForegroundColor Gray',
    '',
  ].join('\r\n');
}

function getSafeServerById(id: string): StoredServer | null {
  if (!/^[a-f0-9]{14}$/.test(id)) return null;
  return serverMap.get(id) ?? null;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '16kb' }));

  app.get('/api/servers', (_req: Request, res: Response) => {
    const countryCounts = new Map<string, { code: string; name: string; count: number }>();
    for (const s of serverList) {
      const existing = countryCounts.get(s.countryShort);
      if (existing) {
        existing.count++;
      } else {
        countryCounts.set(s.countryShort, { code: s.countryShort, name: s.countryLong, count: 1 });
      }
    }

    const countries = Array.from(countryCounts.values()).sort((a, b) => a.name.localeCompare(b.name));

    res.json({
      servers: serverList.map(toSummary),
      scan: { ...scanStatus },
      countries,
    });
  });

  app.post('/api/refresh', (_req: Request, res: Response) => {
    const now = Date.now();
    if (scanStatus.state === 'fetching') {
      res.status(202).json({ started: false, message: 'Fetch already in progress.', scan: { ...scanStatus } });
      return;
    }
    if (now - lastManualRefreshAt < MANUAL_REFRESH_COOLDOWN_MS) {
      const waitSec = Math.ceil((MANUAL_REFRESH_COOLDOWN_MS - (now - lastManualRefreshAt)) / 1000);
      res.status(429).json({
        started: false,
        message: `Please wait ${waitSec}s before refreshing again.`,
        scan: { ...scanStatus },
      });
      return;
    }

    lastManualRefreshAt = now;
    void fetchAndProbeVpnGate();
    res.status(202).json({ started: true, message: 'Fetching and probing VPN Gate relays.', scan: { ...scanStatus } });
  });

  app.post('/api/servers/:id/ping', async (req: Request, res: Response) => {
    const srv = getSafeServerById(String(req.params.id || ''));
    if (!srv) {
      res.status(404).json({ error: 'Relay not found.' });
      return;
    }

    const now = Date.now();
    const lastAt = lastSinglePingMap.get(srv.id) ?? 0;
    if (now - lastAt < SINGLE_PING_COOLDOWN_MS) {
      res.status(429).json({ error: 'Please wait a moment before pinging this relay again.' });
      return;
    }
    lastSinglePingMap.set(srv.id, now);

    await probeSingleServer(srv);
    sortServerList();
    res.json({ server: toSummary(srv) });
  });

  app.get('/api/servers/:id/details', async (req: Request, res: Response) => {
    const srv = getSafeServerById(String(req.params.id || ''));
    if (!srv) {
      res.status(404).json({ error: 'Relay not found.' });
      return;
    }
    const ok = await ensureBackupConfigLoaded(srv);
    if (!ok) {
      res.status(502).json({ error: 'Could not load backup OpenVPN profile right now.' });
      return;
    }
    const dnsGuard = req.query.dnsGuard === '1';
    const payload: VpnServerDetails = {
      ...toSummary(srv),
      cipher: srv.cipher,
      auth: srv.auth,
      devType: srv.devType,
      remoteHost: srv.remoteHost,
      sanitizedConfig: buildExportConfig(srv, dnsGuard),
      removedDirectivesCount: srv.removedDirectivesCount,
      fileName: srv.fileName,
    };
    res.json(payload);
  });

  app.get('/api/servers/:id/ovpn', async (req: Request, res: Response) => {
    const srv = getSafeServerById(String(req.params.id || ''));
    if (!srv) {
      res.status(404).json({ error: 'Relay not found.' });
      return;
    }
    const ok = await ensureBackupConfigLoaded(srv);
    if (!ok) {
      res.status(502).json({ error: 'Could not load backup OpenVPN profile right now.' });
      return;
    }
    const dnsGuard = req.query.dnsGuard === '1';
    const config = buildExportConfig(srv, dnsGuard);
    const safeName = sanitizeFileSegment(srv.fileName.replace(/\.ovpn$/i, ''), 'vpngate') + '.ovpn';

    res.setHeader('Content-Type', 'application/x-openvpn-profile; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(config);
  });

  app.get('/api/servers/:id/launcher', async (req: Request, res: Response) => {
    const srv = getSafeServerById(String(req.params.id || ''));
    if (!srv) {
      res.status(404).json({ error: 'Relay not found.' });
      return;
    }
    const ok = await ensureBackupConfigLoaded(srv);
    if (!ok) {
      res.status(502).json({ error: 'Could not load backup OpenVPN profile right now.' });
      return;
    }
    const dnsGuard = req.query.dnsGuard === '1';
    const script = buildWindowsCmdLauncher(srv, dnsGuard);
    const safeName = 'connect-' + sanitizeFileSegment(srv.fileName.replace(/\.ovpn$/i, ''), 'vpngate') + '.cmd';

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.send(script);
  });

  app.get('/api/windows/companion.ps1', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="GateShift-Windows11-AutoConnect.ps1"');
    res.send(buildWindowsCompanionPs1());
  });

  app.get('/api/windows/run-companion.cmd', (_req: Request, res: Response) => {
    const cmd = [
      '@echo off',
      'title GateShift VPN - Windows 11 Companion',
      'powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0GateShift-Windows11-AutoConnect.ps1"',
      'pause',
      '',
    ].join('\r\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Run-GateShift-Win11.cmd"');
    res.send(cmd);
  });

  app.get('/api/windows/register-protocol.ps1', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Install-GateShift-Protocol.ps1"');
    res.send(buildProtocolRegistrarPs1());
  });

  app.get('/api/windows/MVPN-Setup.cmd', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="MVPN-Windows11-Setup.cmd"');
    res.send(buildGateShiftExeBuilderCmd());
  });

  app.get('/api/windows/MVPN.cs', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="MVPN.cs"');
    res.send(buildGateShiftCSharpSource());
  });

  app.get('/api/windows/GateShiftVPN-Builder.cmd', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="MVPN-Windows11-Setup.cmd"');
    res.send(buildGateShiftExeBuilderCmd());
  });

  app.get('/api/windows/GateShiftVPN.cs', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="MVPN.cs"');
    res.send(buildGateShiftCSharpSource());
  });

  // Boot Vite middleware in development or serve built dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // HMR is disabled in this environment; keep Vite client helpers (updateStyle, createHotContext)
    // while skipping the WebSocket connection attempt that fails behind the proxy on port 24678.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code.replace(
          /transport\.connect\(createHMRHandler\(handleMessage\)\);/g,
          '/* HMR WebSocket disabled */'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GateShift VPN server listening on http://localhost:${PORT}`);
    // Kick off initial background VPN Gate fetch + latency sweep immediately
    void fetchAndProbeVpnGate();
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(() => {
      void fetchAndProbeVpnGate();
    }, REFRESH_INTERVAL_MS);
  });
}

void startServer();
