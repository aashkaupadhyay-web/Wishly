import { describe, expect, it, vi } from "vitest";
import { checkTarget, fetchPage, LIMITS, type RawResponse, type RequestFn } from "@/lib/linkreader/fetch";
import { isPublicIp, safeLookup } from "@/lib/linkreader/net";
import { readPage } from "@/lib/linkreader/page";
import { mergeAttributes } from "@/lib/sources";

describe("SSRF: only public addresses are allowed", () => {
  it("accepts public IPv4 and IPv6", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.216.34", "172.32.0.1", "172.15.255.255", "2606:4700:4700::1111", "2a00:1450:4001:81a::200e"])
      expect(isPublicIp(ip), ip).toBe(true);
  });

  it("rejects loopback, private, link-local (cloud metadata), CGNAT, multicast and reserved ranges", () => {
    for (const ip of [
      "127.0.0.1", "127.255.255.254", "10.0.0.1", "10.255.255.255", "172.16.0.1", "172.31.255.255", "192.168.0.1", "192.168.255.255",
      "169.254.169.254", "169.254.0.1", "100.64.0.1", "100.127.255.255", "0.0.0.0", "0.1.2.3", "224.0.0.1", "239.255.255.255",
      "240.0.0.1", "255.255.255.255", "198.18.0.1", "192.0.2.1", "198.51.100.7", "203.0.113.9",
    ])
      expect(isPublicIp(ip), ip).toBe(false);
  });

  it("rejects IPv6 loopback/unspecified/private/link-local/multicast/transition forms", () => {
    for (const ip of ["::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "64:ff9b::1", "2002:7f00:1::", "2001:db8::1", "fec0::1"])
      expect(isPublicIp(ip), ip).toBe(false);
  });

  it("judges IPv4-mapped IPv6 by the embedded IPv4 address", () => {
    expect(isPublicIp("::ffff:127.0.0.1")).toBe(false);
    expect(isPublicIp("::ffff:10.0.0.5")).toBe(false);
    expect(isPublicIp("::ffff:169.254.169.254")).toBe(false);
    expect(isPublicIp("::ffff:8.8.8.8")).toBe(true);
    // The same addresses written in hex (e.g. 7f00:0001 = 127.0.0.1) must not slip through.
    expect(isPublicIp("::ffff:7f00:1")).toBe(false);
    expect(isPublicIp("::ffff:a00:5")).toBe(false);
    expect(isPublicIp("::ffff:a9fe:a9fe")).toBe(false);
    expect(isPublicIp("0:0:0:0:0:ffff:7f00:1")).toBe(false);
    expect(isPublicIp("::ffff:808:808")).toBe(true);
  });

  it("rejects things that aren't IP addresses at all", () => {
    for (const bad of ["", "abc", "1.2.3", "999.1.1.1", "1.1.1.1.1", "localhost", "0x7f000001", "2130706433"]) expect(isPublicIp(bad), bad).toBe(false);
  });

  it("the socket-level lookup refuses private targets (IP literals and localhost)", async () => {
    const run = (host: string, all = false) =>
      new Promise<{ err: string | null; out: unknown }>((resolve) =>
        safeLookup(host, { all }, (err, address) => resolve({ err: err ? ((err as NodeJS.ErrnoException).code ?? err.message) : null, out: address })),
      );
    expect((await run("127.0.0.1")).err).toBe("EBLOCKED");
    expect((await run("10.0.0.8", true)).err).toBe("EBLOCKED");
    expect((await run("169.254.169.254")).err).toBe("EBLOCKED");
    expect((await run("localhost")).err).toBe("EBLOCKED");
    const pub = await run("8.8.8.8");
    expect(pub.err).toBeNull();
    expect(pub.out).toBe("8.8.8.8");
    const pubAll = await run("8.8.8.8", true);
    expect(pubAll.out).toEqual([{ address: "8.8.8.8", family: 4 }]);
  });
});

describe("the real network code refuses internal addresses", () => {
  it("never connects to a server on this machine, even when called directly", async () => {
    const http = await import("node:http");
    const { nodeRequest } = await import("@/lib/linkreader/fetch");
    let reached = 0;
    const server = http.createServer((_, res) => {
      reached++;
      res.end("secret internal page");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    try {
      for (const host of ["localhost", "127.0.0.1"]) {
        await expect(nodeRequest(new URL(`http://${host}:${port}/`), { timeoutMs: 2000, maxBytes: 1000 })).rejects.toMatchObject({ code: "EBLOCKED" });
      }
      expect(reached).toBe(0); // the internal server never saw a request
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});

describe("target checks before any request", () => {
  const t = (u: string) => checkTarget(new URL(u));
  it("allows normal public http(s) pages", () => {
    expect(t("https://www.example.com/p/black-tote")).toBe("ok");
    expect(t("http://example.com:80/x")).toBe("ok");
    expect(t("https://example.com:443/x")).toBe("ok");
  });
  it("rejects odd ports, other schemes, credentials, internal names and private IP literals", () => {
    expect(t("https://example.com:8443/x")).toBe("invalid");
    expect(t("http://example.com:22/")).toBe("invalid");
    expect(t("ftp://example.com/x")).toBe("invalid");
    expect(t("https://user:pw@example.com/")).toBe("invalid");
    expect(t("http://localhost/")).toBe("invalid");
    expect(t("http://printer.local/")).toBe("invalid");
    expect(t("http://127.0.0.1/")).toBe("invalid");
    expect(t("http://[::1]/")).toBe("invalid");
    expect(t("http://169.254.169.254/latest/meta-data/")).toBe("invalid");
  });
});

const ok = (body = "<html></html>", headers: RawResponse["headers"] = { "content-type": "text/html; charset=utf-8" }): RawResponse => ({ status: 200, headers, body });
const redirect = (to: string, status = 302): RawResponse => ({ status, headers: { location: to }, body: "" });
const seq = (...responses: (RawResponse | Error)[]) => {
  let i = 0;
  const fn = vi.fn(async () => {
    const r = responses[Math.min(i++, responses.length - 1)];
    if (r instanceof Error) throw r;
    return r;
  });
  return fn as unknown as RequestFn & { mock: { calls: unknown[][] } };
};

describe("fetchPage limits and redirects", () => {
  it("returns the HTML of a normal page", async () => {
    const out = await fetchPage("https://shop.example/p/1", seq(ok("<title>Hi</title>")));
    expect(out).toEqual({ ok: true, html: "<title>Hi</title>", finalUrl: "https://shop.example/p/1" });
  });

  it("follows relative and absolute redirects, re-checking each hop", async () => {
    const req = seq(redirect("/en/product"), redirect("https://cdn.example/final"), ok("done"));
    const out = await fetchPage("https://shop.example/p/1", req);
    expect(out).toMatchObject({ ok: true, finalUrl: "https://cdn.example/final" });
    expect((req.mock.calls[1][0] as URL).href).toBe("https://shop.example/en/product");
  });

  it("refuses a redirect into the internal network (the classic SSRF trick) without requesting it", async () => {
    for (const target of ["http://169.254.169.254/latest/meta-data/", "http://127.0.0.1:8080/admin", "http://localhost/", "http://10.0.0.5/", "file:///etc/passwd", "http://example.com:8080/"]) {
      const req = seq(redirect(target));
      const out = await fetchPage("https://shop.example/p/1", req);
      expect(out.ok, target).toBe(false);
      expect(req.mock.calls, target).toHaveLength(1); // only the original page was ever requested
    }
  });

  it("stops after too many redirects", async () => {
    const out = await fetchPage("https://a.example/", seq(redirect("https://b.example/")));
    expect(out).toEqual({ ok: false, reason: "too-many-redirects" });
  });

  it("never requests unsafe starting URLs", async () => {
    for (const u of ["http://169.254.169.254/", "http://localhost:3000/", "https://example.com:9999/", "javascript:alert(1)", "not a url", "ftp://x.example/"]) {
      const req = seq(ok());
      const out = await fetchPage(u, req);
      expect(out.ok, u).toBe(false);
      expect(req.mock.calls, u).toHaveLength(0);
    }
  });

  it("reports sites that block automated reading, and does not retry or work around it", async () => {
    for (const status of [401, 403, 429, 503]) {
      const req = seq({ status, headers: {}, body: "" });
      expect(await fetchPage("https://shop.example/p", req)).toEqual({ ok: false, reason: "blocked-by-site" });
      expect(req.mock.calls).toHaveLength(1);
    }
    expect(await fetchPage("https://shop.example/p", seq({ status: 404, headers: {}, body: "" }))).toEqual({ ok: false, reason: "http-error" });
  });

  it("only accepts HTML", async () => {
    expect(await fetchPage("https://shop.example/f.pdf", seq(ok("%PDF", { "content-type": "application/pdf" })))).toEqual({ ok: false, reason: "not-html" });
    expect(await fetchPage("https://shop.example/i.png", seq(ok("", { "content-type": "image/png" })))).toEqual({ ok: false, reason: "not-html" });
  });

  it("maps network failures to a reason instead of throwing", async () => {
    expect(await fetchPage("https://shop.example/", seq(Object.assign(new Error("x"), { code: "ETIMEDOUT" })))).toEqual({ ok: false, reason: "timeout" });
    expect(await fetchPage("https://shop.example/", seq(Object.assign(new Error("blocked"), { code: "EBLOCKED" })))).toEqual({ ok: false, reason: "blocked-address" });
    expect(await fetchPage("https://shop.example/", seq(new Error("ECONNRESET")))).toEqual({ ok: false, reason: "network" });
  });

  it("has conservative limits", () => {
    expect(LIMITS.maxRedirects).toBeLessThanOrEqual(3);
    expect(LIMITS.timeoutMs).toBeLessThanOrEqual(8000);
    expect(LIMITS.maxBytes).toBeLessThanOrEqual(1_000_000);
  });
});

describe("readPage: only what the page itself states", () => {
  const wrap = (head: string) => `<!doctype html><html><head>${head}</head><body>x</body></html>`;

  it("reads schema.org Product JSON-LD (name, brand, color, material, USD price, image)", () => {
    const html = wrap(`
      <title>Atlas Tote | Maison Larue</title>
      <meta property="og:site_name" content="Maison Larue">
      <script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Atlas Structured Work Tote","brand":{"@type":"Brand","name":"Larue"},
        "color":"Black","material":"Leather","description":"A structured tote with gold-tone hardware and a zip closure.",
        "image":["/img/atlas.jpg"],"offers":{"@type":"Offer","price":"248.00","priceCurrency":"USD"}}</script>`);
    const p = readPage(html, "https://shop.example/atlas");
    expect(p).toMatchObject({ found: true, name: "Atlas Structured Work Tote", retailer: "Maison Larue", price: 248, image_url: "https://shop.example/img/atlas.jpg" });
    expect(p.attributes).toMatchObject({ category: "Tote", color: "Black", material: "Leather", style: "Structured", hardware: "Gold", closure: "Zipper" });
  });

  it("finds the Product inside @graph and arrays, and ignores malformed JSON-LD blocks", () => {
    const html = wrap(`
      <script type="application/ld+json">{ this is not json }</script>
      <script type="application/ld+json">{"@graph":[{"@type":"WebSite","name":"Shop"},{"@type":["Product","Thing"],"name":"Canvas Crossbody Bag","description":"Brown canvas"}]}</script>`);
    const p = readPage(html, "https://shop.example/x");
    expect(p.name).toBe("Canvas Crossbody Bag");
    expect(p.attributes).toMatchObject({ category: "Crossbody", material: "Canvas", color: "Brown" });
  });

  it("only reports a price that is one clear USD amount", () => {
    const price = (offers: unknown) => readPage(wrap(`<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "Bag", offers })}</script>`), "https://s.example/x").price;
    expect(price({ price: 99.5, priceCurrency: "USD" })).toBe(99.5);
    expect(price({ price: "1,299.00", priceCurrency: "usd" })).toBe(1299);
    expect(price({ price: 90, priceCurrency: "EUR" })).toBeNull();
    expect(price({ lowPrice: 50, highPrice: 90, priceCurrency: "USD" })).toBeNull();
    expect(price({ price: "free", priceCurrency: "USD" })).toBeNull();
    expect(price({ price: -5, priceCurrency: "USD" })).toBeNull();
    expect(price(undefined)).toBeNull();
  });

  it("falls back to Open Graph tags (any attribute order/quotes) and the page title", () => {
    const og = readPage(wrap(`<meta content='Black leather tote' property='og:title'><meta name="og:description" content="Gold hardware &amp; zip top">`), "https://www.shop.example/p");
    expect(og).toMatchObject({ found: true, name: "Black leather tote", retailer: "shop.example" });
    expect(og.attributes).toMatchObject({ color: "Black", material: "Leather", hardware: "Gold", closure: "Zipper" });
    const title = readPage(wrap(`<title>Suede Bucket Bag | Some Shop</title>`), "https://s.example/p");
    expect(title.name).toBe("Suede Bucket Bag");
  });

  it("treats bot-wall and verification pages as unreadable, never as a product", () => {
    for (const t of ["Access Denied", "Just a moment...", "Attention Required! | Cloudflare", "Are you a robot?", "Pardon Our Interruption"]) {
      const p = readPage(wrap(`<title>${t}</title>`), "https://shop.example/p");
      expect(p, t).toMatchObject({ found: false, blockedPage: true, name: null });
    }
  });

  it("returns nothing for pages with no product details", () => {
    expect(readPage(wrap(""), "https://s.example/").found).toBe(false);
    expect(readPage("", "https://s.example/").found).toBe(false);
  });

  it("drops unsafe image URLs and leaves ambiguous attributes unknown", () => {
    const html = wrap(`<script type="application/ld+json">{"@type":"Product","name":"Tote in black and brown","image":"javascript:alert(1)"}</script>`);
    const p = readPage(html, "https://s.example/x");
    expect(p.image_url).toBeNull();
    expect(p.attributes.color).toBeNull();
    expect(p.attributes.category).toBe("Tote");
  });

  it("does not read attributes from the rest of the page (only product-describing fields)", () => {
    const html = `<html><head><script type="application/ld+json">{"@type":"Product","name":"Plain Tote"}</script></head><body>Customers also bought: red suede satchel with gold hardware</body></html>`;
    const p = readPage(html, "https://s.example/x");
    expect(p.attributes).toMatchObject({ category: "Tote", color: null, material: null, hardware: null });
  });
});

describe("link reader on/off switch", () => {
  it("is on by default and only off when explicitly disabled", async () => {
    const { linkReaderOn } = await import("@/lib/linkreader/flag");
    for (const v of [undefined, "", "true", "TRUE", "1", "yes", "anything"]) expect(linkReaderOn(v), String(v)).toBe(true);
    for (const v of ["false", "FALSE", " false ", "0", "off", "no"]) expect(linkReaderOn(v), v).toBe(false);
  });
});

describe("mergeAttributes", () => {
  it("prefers the page and fills gaps from the address", () => {
    const merged = mergeAttributes({ color: "Black", material: null }, { color: "Brown", material: "Suede", category: "Tote" });
    expect(merged).toMatchObject({ color: "Black", material: "Suede", category: "Tote", hardware: null });
  });
});
