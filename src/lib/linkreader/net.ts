import dns from "node:dns";
import net from "node:net";

/**
 * Network safety for the link reader (SSRF protection). A request may only ever connect to a PUBLIC
 * internet address: loopback, private ranges, link-local (cloud metadata at 169.254.169.254), carrier
 * NAT, multicast, documentation/benchmark ranges and their IPv6 equivalents are all refused. The check
 * happens inside the socket's DNS lookup, so the address that is validated is the address that is used
 * (no DNS-rebinding gap between "check" and "connect").
 */
const blocked = new net.BlockList();
for (const [net4, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net4, bits, "ipv4");
for (const [net6, bits] of [
  // Note: no "::ffff:0:0/96" rule. Node's BlockList matches every IPv4 address against it, which would
  // block the whole internet. IPv4-mapped IPv6 is handled in isPublicIp() by judging the embedded IPv4.
  ["::", 128], ["::1", 128], ["64:ff9b::", 96], ["100::", 64], ["2001::", 32],
  ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8],
] as const) blocked.addSubnet(net6, bits, "ipv6");

/** True only for a syntactically valid IP that is routable on the public internet. */
export function isPublicIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 0) return false;
  // IPv4-mapped IPv6 (::ffff:a.b.c.d): judge the embedded IPv4 address by the IPv4 rules.
  const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPublicIp(mapped[1]);
  return !blocked.check(ip, family === 4 ? "ipv4" : "ipv6");
}

type LookupCb = (err: NodeJS.ErrnoException | null, address?: string | dns.LookupAddress[], family?: number) => void;

/** Drop-in for the `lookup` option of http(s).request: resolves, then refuses non-public addresses. */
export function safeLookup(hostname: string, options: dns.LookupOptions, cb: LookupCb): void {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err);
    const ok = (addresses as dns.LookupAddress[]).filter((a) => isPublicIp(a.address));
    if (ok.length === 0) {
      const e: NodeJS.ErrnoException = new Error("Address is not a public internet address") as NodeJS.ErrnoException;
      e.code = "EBLOCKED";
      return cb(e);
    }
    if (options.all) return cb(null, ok);
    cb(null, ok[0].address, ok[0].family);
  });
}
