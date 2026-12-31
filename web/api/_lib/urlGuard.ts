import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // unspecified, private, loopback
  if (a === 169 && b === 254) return true; // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA private
  if (normalized.startsWith('fe80:')) return true; // link-local
  if (normalized.startsWith('ff')) return true; // multicast
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice('::ffff:'.length);
    return net.isIPv4(v4) ? isBlockedIpv4(v4) : true;
  }
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) return isBlockedIpv4(ip);
  if (kind === 6) return isBlockedIpv6(ip);
  return true;
}

export function validateCustomEndpointSyntax(rawUrl: string): URL {
  const cleaned = (rawUrl || '').trim();
  if (!cleaned) {
    throw new Error('Custom endpoint URL is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error('Invalid endpoint URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Custom AI provider endpoints must use HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Endpoint URLs must not contain embedded credentials.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.localhost') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Local, internal, or metadata endpoint addresses are not allowed.');
  }
  if (net.isIP(host) !== 0) {
    throw new Error('Raw IP addresses are not allowed for custom AI endpoints. Use a public HTTPS domain.');
  }
  return parsed;
}

export async function assertSafeCustomEndpoint(rawUrl: string): Promise<string> {
  const parsed = validateCustomEndpointSyntax(rawUrl);
  const host = parsed.hostname;
  let records: Array<{ address: string }>;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve custom endpoint hostname '${host}'.`);
  }
  if (records.length === 0) {
    throw new Error(`Custom endpoint hostname '${host}' returned no DNS records.`);
  }
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new Error('Custom endpoint resolves to a restricted private or loopback network address.');
    }
  }
  // Strip trailing slash and reject fragments/queries.
  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return `https://${parsed.host}${normalizedPath}`;
}
