import dns from 'dns/promises';
import http from 'http';
import https from 'https';
import net from 'net';

export interface UrlMetadataResult {
  isUrl: boolean;
  normalizedUrl: string | null;
  fetched: boolean;
  title: string | null;
  description: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  siteName: string | null;
  textSnippet: string | null;
  fallbackReason?: string;
}

const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 262_144; // 256 KB streaming read limit
const FETCH_TIMEOUT_MS = 5000;

interface PinnedTarget {
  url: URL;
  address: string;
  family: 4 | 6;
}

function isBlockedIpv4Parts(parts: number[]): boolean {
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true; // Unspecified, RFC1918, Loopback
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT (RFC 6598)
  if (a === 169 && b === 254) return true; // Link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // IETF protocol assignments
  if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast & reserved/broadcast (224.0.0.0/4+)
  return false;
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  return isBlockedIpv4Parts(parts);
}

/**
 * Expands any IPv6 string (compressed, mixed IPv4-embedded, or full hex)
 * into eight 16-bit integer words so hex-encoded IPv4-mapped/NAT64/6to4
 * addresses cannot evade string prefix checks.
 */
function parseIpv6Words(rawIp: string): number[] | null {
  if (rawIp.includes('%')) {
    return null; // Reject scoped / zone-ID IPv6 literals outright
  }

  let ip = rawIp.toLowerCase();
  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSegmentList = (segment: string): number[] | null => {
    if (!segment) return [];
    const tokens = segment.split(':');
    const words: number[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (!token) return null;
      if (token.includes('.')) {
        // Dotted-quad IPv4 suffix may only appear at the end
        if (i !== tokens.length - 1) return null;
        const ipv4 = token.split('.').map(Number);
        if (
          ipv4.length !== 4 ||
          ipv4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
        ) {
          return null;
        }
        words.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        words.push(parseInt(token, 16));
      }
    }
    return words;
  };

  if (doubleColonParts.length === 2) {
    const left = parseSegmentList(doubleColonParts[0]);
    const right = parseSegmentList(doubleColonParts[1]);
    if (!left || !right) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    return [...left, ...Array<number>(missing).fill(0), ...right];
  }

  const words = parseSegmentList(ip);
  return words && words.length === 8 ? words : null;
}

function wordsToIpv4Parts(hi: number, lo: number): number[] {
  return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
}

function isBlockedIpv6(ip: string): boolean {
  const words = parseIpv6Words(ip);
  if (!words) return true;

  const [w0, w1, w2, w3, w4, w5, w6, w7] = words;
  const allZeroPrefix5 = w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0;

  // Unspecified :: and Loopback ::1
  if (allZeroPrefix5 && w5 === 0 && w6 === 0 && (w7 === 0 || w7 === 1)) {
    return true;
  }

  // IPv4-mapped (::ffff:0:0/96) — covers both ::ffff:127.0.0.1 and ::ffff:7f00:1
  if (allZeroPrefix5 && w5 === 0xffff) {
    return isBlockedIpv4Parts(wordsToIpv4Parts(w6, w7));
  }

  // IPv4-compatible (::/96)
  if (allZeroPrefix5 && w5 === 0) {
    return isBlockedIpv4Parts(wordsToIpv4Parts(w6, w7));
  }

  // IPv4-translated (::ffff:0:0:0/96)
  if (w0 === 0 && w1 === 0 && w2 === 0 && w3 === 0 && w4 === 0xffff && w5 === 0) {
    return isBlockedIpv4Parts(wordsToIpv4Parts(w6, w7));
  }

  // NAT64 well-known (64:ff9b::/96) & local-use (64:ff9b:1::/48)
  if (w0 === 0x0064 && w1 === 0xff9b) {
    if (w2 === 1) return true;
    if (w2 === 0 && w3 === 0 && w4 === 0 && w5 === 0) {
      return isBlockedIpv4Parts(wordsToIpv4Parts(w6, w7));
    }
  }

  // 6to4 (2002::/16) — inspect embedded IPv4
  if (w0 === 0x2002) {
    return isBlockedIpv4Parts(wordsToIpv4Parts(w1, w2));
  }

  // Teredo (2001::/32), Benchmarking (2001:2::/48), Documentation (2001:db8::/32)
  if (w0 === 0x2001 && (w1 === 0x0000 || w1 === 0x0002 || w1 === 0x0db8)) {
    return true;
  }

  // Discard-Only (100::/64)
  if (w0 === 0x0100 && w1 === 0 && w2 === 0 && w3 === 0) {
    return true;
  }

  // Unique Local (fc00::/7), Link-Local (fe80::/10), Site-Local (fec0::/10), Multicast (ff00::/8)
  if ((w0 & 0xfe00) === 0xfc00) return true;
  if ((w0 & 0xffc0) === 0xfe80) return true;
  if ((w0 & 0xffc0) === 0xfec0) return true;
  if ((w0 & 0xff00) === 0xff00) return true;

  return false;
}

export function isBlockedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  if (net.isIPv4(normalized)) {
    return isBlockedIpv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    return isBlockedIpv6(normalized);
  }
  return true;
}

function stripIpv6Brackets(hostname: string): string {
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    return hostname.slice(1, -1);
  }
  return hostname;
}

/**
 * Validates scheme, hostname, and DNS records once, returning a pinned public IP
 * so the subsequent socket connection cannot be redirected via DNS rebinding.
 */
async function resolveAndPinExternalUrl(rawUrl: string): Promise<PinnedTarget | null> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  const host = stripIpv6Brackets(parsed.hostname.toLowerCase());
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return null;
  }

  const literalFamily = net.isIP(host);
  if (literalFamily === 4 || literalFamily === 6) {
    if (isBlockedIp(host)) return null;
    return {
      url: parsed,
      address: host,
      family: literalFamily,
    };
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some((record) => isBlockedIp(record.address))) {
      return null;
    }
    const primary = records.find((r) => r.family === 4) ?? records[0];
    if (primary.family !== 4 && primary.family !== 6) {
      return null;
    }
    return {
      url: parsed,
      address: primary.address,
      family: primary.family,
    };
  } catch {
    return null;
  }
}

interface HttpPinnedResult {
  statusCode: number;
  locationHeader: string | null;
  contentType: string;
  bodyText: string;
}

/**
 * Performs a single HTTP/HTTPS GET pinned strictly to the validated IP address
 * while preserving the original hostname for TLS SNI and Host headers, and stops
 * reading the response stream immediately once MAX_HTML_BYTES (256 KB) is reached.
 */
function requestPinnedUrl(
  target: PinnedTarget,
  timeoutMs: number
): Promise<HttpPinnedResult> {
  return new Promise((resolve, reject) => {
    const isHttps = target.url.protocol === 'https:';
    const transport = isHttps ? https : http;
    let settled = false;

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const pinnedLookup: http.RequestOptions['lookup'] = (
      _hostname,
      options,
      callback
    ) => {
      if (typeof (options as unknown) === 'function') {
        (
          options as unknown as (
            err: NodeJS.ErrnoException | null,
            address: string,
            family: number
          ) => void
        )(null, target.address, target.family);
        return;
      }
      if (options && (options as { all?: boolean }).all) {
        (
          callback as unknown as (
            err: NodeJS.ErrnoException | null,
            addresses: Array<{ address: string; family: number }>
          ) => void
        )(null, [{ address: target.address, family: target.family }]);
        return;
      }
      callback(null, target.address, target.family);
    };

    const req = transport.request(
      target.url,
      {
        method: 'GET',
        lookup: pinnedLookup,
        timeout: Math.max(250, timeoutMs),
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; CuratedIndexBot/1.0)',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Encoding': 'identity',
        },
        ...(isHttps ? { servername: stripIpv6Brackets(target.url.hostname) } : {}),
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;
        const rawLocation = res.headers.location;
        const locationHeader = Array.isArray(rawLocation)
          ? rawLocation[0] ?? null
          : rawLocation ?? null;
        const contentTypeHeader = res.headers['content-type'];
        const contentType = Array.isArray(contentTypeHeader)
          ? contentTypeHeader[0] ?? ''
          : contentTypeHeader ?? '';

        // Redirects are handled hop-by-hop by the caller without buffering body.
        if (statusCode >= 300 && statusCode < 400) {
          res.destroy();
          if (!settled) {
            settled = true;
            resolve({
              statusCode,
              locationHeader,
              contentType,
              bodyText: '',
            });
          }
          return;
        }

        if (statusCode < 200 || statusCode >= 300) {
          res.destroy();
          if (!settled) {
            settled = true;
            resolve({
              statusCode,
              locationHeader: null,
              contentType,
              bodyText: '',
            });
          }
          return;
        }

        const lowerType = contentType.toLowerCase();
        if (
          !lowerType.includes('text/html') &&
          !lowerType.includes('application/xhtml')
        ) {
          res.destroy();
          if (!settled) {
            settled = true;
            resolve({
              statusCode,
              locationHeader: null,
              contentType,
              bodyText: '',
            });
          }
          return;
        }

        const declaredLength = Number(res.headers['content-length']);
        if (Number.isFinite(declaredLength) && declaredLength > MAX_HTML_BYTES * 8) {
          // Allow pages slightly larger than 256 KB since we stream-slice at 256 KB,
          // but reject multi-megabyte downloads immediately before reading chunks.
          res.destroy();
          finishError(new Error('Response exceeded maximum allowed size.'));
          return;
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let truncated = false;

        res.on('data', (chunk: Buffer | string) => {
          if (settled || truncated) return;
          const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
          const remaining = MAX_HTML_BYTES - totalBytes;
          if (buf.length >= remaining) {
            chunks.push(buf.subarray(0, remaining));
            totalBytes = MAX_HTML_BYTES;
            truncated = true;
            res.destroy();
            req.destroy();
            settled = true;
            resolve({
              statusCode,
              locationHeader: null,
              contentType,
              bodyText: Buffer.concat(chunks, totalBytes).toString('utf8'),
            });
            return;
          }
          chunks.push(buf);
          totalBytes += buf.length;
        });

        res.on('end', () => {
          if (settled) return;
          settled = true;
          resolve({
            statusCode,
            locationHeader: null,
            contentType,
            bodyText: Buffer.concat(chunks, totalBytes).toString('utf8'),
          });
        });

        res.on('error', (err) => {
          if (truncated && settled) return;
          finishError(err);
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Request timed out.'));
    });

    req.on('error', (err) => {
      finishError(err);
    });

    req.end();
  });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

function extractMetaContent(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
    'i'
  );
  const patternB = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${escaped}["'][^>]*>`,
    'i'
  );
  const match = html.match(patternA) || html.match(patternB);
  return match?.[1] ? decodeHtmlEntities(match[1].trim()) : null;
}

function extractTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) return null;
  return decodeHtmlEntities(match[1].replace(/\s+/g, ' ').trim()) || null;
}

function extractTextSnippet(html: string): string | null {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const normalized = decodeHtmlEntities(cleaned).replace(/\s+/g, ' ').trim();
  return normalized ? normalized.slice(0, 900) : null;
}

function emptyUrlFailure(normalizedUrl: string, fallbackReason: string): UrlMetadataResult {
  return {
    isUrl: true,
    normalizedUrl,
    fetched: false,
    title: null,
    description: null,
    ogTitle: null,
    ogDescription: null,
    siteName: null,
    textSnippet: null,
    fallbackReason,
  };
}

/**
 * Checks whether the pasted text is a standalone URL. If so, validates DNS once,
 * pins the resolved public IP per hop across up to 3 redirects, and streams at most
 * 256 KB of HTML metadata within a 5-second total budget.
 */
export async function inspectPastedUrl(rawInput: string): Promise<UrlMetadataResult> {
  const trimmed = rawInput.trim();
  const looksLikeUrl = /^https?:\/\/\S+$/i.test(trimmed);

  if (!looksLikeUrl) {
    return {
      isUrl: false,
      normalizedUrl: null,
      fetched: false,
      title: null,
      description: null,
      ogTitle: null,
      ogDescription: null,
      siteName: null,
      textSnippet: null,
    };
  }

  let currentTarget = await resolveAndPinExternalUrl(trimmed);
  if (!currentTarget) {
    return emptyUrlFailure(
      trimmed,
      'URL points to a restricted or unresolvable host.'
    );
  }

  const initialNormalizedUrl = currentTarget.url.toString();
  const deadline = Date.now() + FETCH_TIMEOUT_MS;

  try {
    let result: HttpPinnedResult | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        return emptyUrlFailure(initialNormalizedUrl, 'Request timed out.');
      }

      result = await requestPinnedUrl(currentTarget, remainingMs);

      if (result.statusCode >= 300 && result.statusCode < 400) {
        if (!result.locationHeader) {
          return emptyUrlFailure(
            initialNormalizedUrl,
            `Site responded with redirect HTTP ${result.statusCode} without a Location header.`
          );
        }
        if (hop === MAX_REDIRECTS) {
          return emptyUrlFailure(
            initialNormalizedUrl,
            `Exceeded maximum of ${MAX_REDIRECTS} redirects.`
          );
        }

        let resolvedRedirectUrl: string;
        try {
          resolvedRedirectUrl = new URL(
            result.locationHeader,
            currentTarget.url
          ).toString();
        } catch {
          return emptyUrlFailure(
            initialNormalizedUrl,
            'Site returned an invalid redirect URL.'
          );
        }

        const nextTarget = await resolveAndPinExternalUrl(resolvedRedirectUrl);
        if (!nextTarget) {
          return emptyUrlFailure(
            initialNormalizedUrl,
            'Redirect target points to a restricted or unresolvable host.'
          );
        }

        currentTarget = nextTarget;
        continue;
      }

      break;
    }

    if (!result || result.statusCode < 200 || result.statusCode >= 300) {
      return emptyUrlFailure(
        initialNormalizedUrl,
        `Site responded with HTTP ${result?.statusCode ?? 'unknown'}.`
      );
    }

    const lowerType = result.contentType.toLowerCase();
    if (
      !lowerType.includes('text/html') &&
      !lowerType.includes('application/xhtml')
    ) {
      return emptyUrlFailure(
        initialNormalizedUrl,
        'URL did not return HTML content.'
      );
    }

    const rawHtml = result.bodyText;

    return {
      isUrl: true,
      normalizedUrl: currentTarget.url.toString(),
      fetched: true,
      title: extractTitle(rawHtml),
      description: extractMetaContent(rawHtml, 'description'),
      ogTitle: extractMetaContent(rawHtml, 'og:title'),
      ogDescription: extractMetaContent(rawHtml, 'og:description'),
      siteName: extractMetaContent(rawHtml, 'og:site_name'),
      textSnippet: extractTextSnippet(rawHtml),
    };
  } catch (error) {
    return emptyUrlFailure(
      initialNormalizedUrl,
      error instanceof Error ? error.message : 'Request timed out or was blocked.'
    );
  }
}
