import dns from 'dns/promises';
import net from 'net';
import { config, PLATFORM_RULES, THUMB_HOST_SUFFIXES } from '../config/index.js';
import { createHttpError } from './errors.js';

function hostMatchesDomain(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function isBlockedHostname(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa') ||
    host === 'metadata.google.internal' ||
    host === 'metadata'
  ) {
    return true;
  }
  return false;
}

function isPrivateOrReservedIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true;                           // 0.0.0.0/8
  if (a === 10) return true;                          // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true;  // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true;                         // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true;            // 169.254.0.0/16 (link-local/metadata)
  if (a === 172 && b >= 16 && b <= 31) return true;   // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true;   // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true;   // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true;            // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24
  if (a >= 224) return true;                          // multicast & reserved
  return false;
}

function isPrivateOrReservedIpv6(rawIp) {
  const ip = rawIp.toLowerCase().split('%')[0];
  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 (ULA)
  if (/^fe[89ab]/.test(ip)) return true;                       // fe80::/10 (link-local)
  if (ip.startsWith('ff')) return true;                        // multicast

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  const mappedPrefix = '::ffff:';
  if (ip.startsWith(mappedPrefix)) {
    const rest = ip.slice(mappedPrefix.length);
    if (net.isIPv4(rest)) return isPrivateOrReservedIpv4(rest);
    const hexMatch = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMatch) {
      const hi = parseInt(hexMatch[1], 16);
      const lo = parseInt(hexMatch[2], 16);
      const v4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      return isPrivateOrReservedIpv4(v4);
    }
    return true;
  }

  return false;
}

export function isPrivateOrReservedIp(ip) {
  const kind = net.isIP(ip);
  if (kind === 4) return isPrivateOrReservedIpv4(ip);
  if (kind === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

async function assertPublicDnsResolution(hostname) {
  let records;
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw createHttpError(400, 'Não foi possível resolver o domínio informado.');
  }
  if (!Array.isArray(records) || records.length === 0) {
    throw createHttpError(400, 'Domínio inválido ou inexistente.');
  }
  for (const rec of records) {
    if (!rec || !rec.address || isPrivateOrReservedIp(rec.address)) {
      throw createHttpError(400, 'Este endereço não é permitido.');
    }
  }
}

export function detectPlatformFromHost(hostname) {
  const host = hostname.toLowerCase();
  for (const rule of PLATFORM_RULES) {
    if (rule.hosts.some((allowed) => hostMatchesDomain(host, allowed))) {
      return { id: rule.id, label: rule.label };
    }
  }
  return null;
}

export async function validateMediaUrl(rawUrl, { skipDnsLookup = false } = {}) {
  if (typeof rawUrl !== 'string') {
    throw createHttpError(400, 'Informe uma URL válida.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw createHttpError(400, 'A URL informada está vazia ou é grande demais.');
  }
  if (trimmed.startsWith('-') || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw createHttpError(400, 'A URL contém caracteres inválidos.');
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw createHttpError(400, 'Formato de URL inválido. Envie um link completo começando com https://');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw createHttpError(400, 'Apenas links HTTP e HTTPS são permitidos.');
  }
  if (parsed.username || parsed.password) {
    throw createHttpError(400, 'Links com credenciais embutidas não são permitidos.');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw createHttpError(400, 'Porta não permitida neste link.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(host) !== 0 || isBlockedHostname(host)) {
    throw createHttpError(400, 'Este endereço não é permitido.');
  }

  const matched = detectPlatformFromHost(host);
  if (!matched && !config.allowAllYtDlpPlatforms) {
    throw createHttpError(
      400,
      'Plataforma não suportada. Use links do YouTube, Instagram, Twitter / X ou outra plataforma habilitada.'
    );
  }

  if (!skipDnsLookup) {
    await assertPublicDnsResolution(host);
  }

  return {
    url: parsed.href,
    platform: matched ? matched.id : 'other',
    platformLabel: matched ? matched.label : host,
    hostname: host
  };
}

export function isAllowedThumbnailUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== '443') return null;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(host) !== 0 || isBlockedHostname(host)) return null;
  if (!THUMB_HOST_SUFFIXES.some((suffix) => hostMatchesDomain(host, suffix))) {
    return null;
  }
  return parsed.href;
}

export async function assertThumbnailDnsSafe(rawUrl) {
  const safe = isAllowedThumbnailUrl(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    await assertPublicDnsResolution(parsed.hostname.toLowerCase());
    return safe;
  } catch {
    return null;
  }
}
