import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import { isSafeHttpUrl } from "../validation";
import { isPublicIp, safeLookup } from "./net";

/**
 * Fetches ONE public web page the user pasted, for a link preview (like a chat app unfurling a link).
 * Hard limits: public addresses only (see net.ts), http/https on the default ports, at most 3
 * redirects (each re-validated), 6 s total, 1 MB of decoded HTML, HTML only, no cookies, no login,
 * and nothing is stored. It identifies itself honestly and never tries to get around a block.
 */
export const LIMITS = { timeoutMs: 6000, maxBytes: 1_000_000, maxRedirects: 3 };
const USER_AGENT = "Mozilla/5.0 (compatible; WishlyLinkReader/1.0; +https://github.com/aashkaupadhyay-web/Wishly)";

export interface RawResponse {
  status: number;
  headers: Record<string, string | undefined>;
  body: string;
}
/** The network step, injectable so the redirect/limit logic can be tested without sockets. */
export type RequestFn = (url: URL, opts: { timeoutMs: number; maxBytes: number }) => Promise<RawResponse>;

export type FetchOutcome =
  | { ok: true; html: string; finalUrl: string }
  | { ok: false; reason: "invalid" | "blocked-address" | "blocked-by-site" | "not-html" | "http-error" | "too-many-redirects" | "timeout" | "network" };

export function checkTarget(u: URL): "ok" | "invalid" | "blocked-address" {
  if (u.protocol !== "http:" && u.protocol !== "https:") return "invalid";
  if (u.port && u.port !== "80" && u.port !== "443") return "invalid";
  if (!isSafeHttpUrl(u.href)) return "invalid";
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !isPublicIp(host)) return "blocked-address";
  return "ok";
}

const blockedError = () => Object.assign(new Error("Address is not a public internet address"), { code: "EBLOCKED" });

export const nodeRequest: RequestFn = (url, { timeoutMs, maxBytes }) =>
  new Promise((resolve, reject) => {
    // Node skips the DNS lookup (and so our guard) for IP-address hosts, so check those here too.
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(host) && !isPublicIp(host)) return reject(blockedError());
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ""),
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        lookup: safeLookup as never,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
          "Accept-Language": "en-US,en;q=0.8",
          "Accept-Encoding": "gzip, deflate, br",
        },
      },
      (res) => {
        // Last line of defence: whatever we ended up connected to must be a public address.
        const remote = res.socket?.remoteAddress;
        if (remote && !isPublicIp(remote)) {
          res.destroy();
          reject(blockedError());
          return;
        }
        const headers: Record<string, string | undefined> = {};
        for (const [k, v] of Object.entries(res.headers)) headers[k] = Array.isArray(v) ? v[0] : v;
        const status = res.statusCode ?? 0;
        const type = (headers["content-type"] ?? "").toLowerCase();
        // Don't download bodies we won't use (redirects, errors, non-HTML).
        if (status >= 300 || (type && !/html|xml/.test(type))) {
          res.resume();
          resolve({ status, headers, body: "" });
          return;
        }
        const enc = (headers["content-encoding"] ?? "").toLowerCase();
        const stream: NodeJS.ReadableStream =
          enc === "gzip" ? res.pipe(zlib.createGunzip())
          : enc === "deflate" ? res.pipe(zlib.createInflate())
          : enc === "br" ? res.pipe(zlib.createBrotliDecompress())
          : res;
        const chunks: Buffer[] = [];
        let size = 0;
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          const charset = /charset=([\w-]+)/i.exec(type)?.[1] ?? "utf-8";
          let text: string;
          try {
            text = new TextDecoder(charset).decode(Buffer.concat(chunks));
          } catch {
            text = new TextDecoder("utf-8").decode(Buffer.concat(chunks));
          }
          resolve({ status, headers, body: text });
        };
        stream.on("data", (c: Buffer) => {
          size += c.length;
          chunks.push(size > maxBytes ? c.subarray(0, c.length - (size - maxBytes)) : c);
          // Enough HTML (product data lives in the head). Stop downloading; also defuses decompression bombs.
          if (size >= maxBytes) {
            req.destroy();
            finish();
          }
        });
        stream.on("end", finish);
        stream.on("error", () => (done ? undefined : reject(new Error("stream"))));
      },
    );
    req.setTimeout(timeoutMs, () => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    req.on("error", (e: NodeJS.ErrnoException) => reject(e));
    // Absolute deadline, regardless of how slowly data trickles in.
    const deadline = setTimeout(() => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })), timeoutMs + 500);
    req.on("close", () => clearTimeout(deadline));
    req.end();
  });

export async function fetchPage(rawUrl: string, request: RequestFn = nodeRequest): Promise<FetchOutcome> {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: "invalid" };
  }
  for (let hop = 0; hop <= LIMITS.maxRedirects; hop++) {
    const check = checkTarget(url);
    if (check !== "ok") return { ok: false, reason: check };
    let res: RawResponse;
    try {
      res = await request(url, { timeoutMs: LIMITS.timeoutMs, maxBytes: LIMITS.maxBytes });
    } catch (e) {
      const code = (e as NodeJS.ErrnoException)?.code;
      if (code === "EBLOCKED") return { ok: false, reason: "blocked-address" };
      if (code === "ETIMEDOUT" || /timeout/i.test((e as Error)?.message ?? "")) return { ok: false, reason: "timeout" };
      return { ok: false, reason: "network" };
    }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.location;
      if (!loc) return { ok: false, reason: "http-error" };
      try {
        url = new URL(loc, url); // relative redirects resolve against the current URL; re-validated on the next loop
      } catch {
        return { ok: false, reason: "invalid" };
      }
      continue;
    }
    if (res.status === 401 || res.status === 403 || res.status === 429 || res.status === 503) return { ok: false, reason: "blocked-by-site" };
    if (res.status < 200 || res.status >= 300) return { ok: false, reason: "http-error" };
    const type = (res.headers["content-type"] ?? "").toLowerCase();
    if (type && !/html|xml/.test(type)) return { ok: false, reason: "not-html" };
    return { ok: true, html: res.body, finalUrl: url.href };
  }
  return { ok: false, reason: "too-many-redirects" };
}

export const REASON_TEXT: Record<Extract<FetchOutcome, { ok: false }>["reason"], string> = {
  invalid: "That doesn't look like a link we can open.",
  "blocked-address": "That address isn't a public website, so we didn't open it.",
  "blocked-by-site": "The site doesn't allow automated reading (we don't try to get around that).",
  "not-html": "That link isn't a web page.",
  "http-error": "The page didn't load (it may not exist).",
  "too-many-redirects": "The link redirected too many times.",
  timeout: "The page took too long to respond.",
  network: "We couldn't reach that page.",
};
