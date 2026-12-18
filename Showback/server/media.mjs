import { lookup } from "node:dns/promises";
import { BlockList, isIPv4, isIP } from "node:net";
import { get } from "node:https";

export const MAX_CLIP = 16 * 1024 * 1024;
const denied = new BlockList();
for (const cidr of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/3",
]) {
  const [ip, mask] = cidr.split("/");
  denied.addSubnet(ip, Number(mask));
}
export const remoteAddressOK = (ip) => isIPv4(ip) && !denied.check(ip);
export function parseLocation(value) {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    isIP(u.hostname) ||
    !u.hostname.includes(".") ||
    !/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(u.hostname)
  )
    throw Error("Invalid service storage address");
  return u;
}
/** Only called for storage links received in an authenticated Sign-Speak job response.
 * No browser-supplied URLs. No authorization header. No following redirects.
 */
export async function getClip(value) {
  const u = parseLocation(value);
  const records = await lookup(u.hostname, { family: 4, all: true });
  if (!records.length || !records.every((r) => remoteAddressOK(r.address)))
    throw Error("Storage address unavailable");
  const ip = records[0].address;
  return new Promise((resolve, reject) => {
    const req = get(
      u,
      {
        agent: false,
        family: 4,
        autoSelectFamily: false,
        signal: AbortSignal.timeout(25000),
        lookup(_host, options, callback) {
          if (options?.all) callback(null, [{ address: ip, family: 4 }]);
          else callback(null, ip, 4);
        },
      },
      (res) => {
        const parts = [];
        let length = 0;
        const fail = () => {
          reject(new Error("Clip transport interrupted"));
          res.destroy();
        };
        if (
          res.statusCode !== 200 ||
          Number(res.headers["content-length"]) > MAX_CLIP
        )
          return fail();
        res.on("data", (chunk) => {
          length += chunk.length;
          if (length > MAX_CLIP) fail();
          else parts.push(chunk);
        });
        res.on("error", fail);
        res.on("end", () =>
          res.complete ? resolve(Buffer.concat(parts)) : fail(),
        );
      },
    );
    req.on("error", () => reject(new Error("Clip transport unavailable")));
  });
}
export function isMp4(buffer) {
  return (
    Buffer.isBuffer(buffer) &&
    buffer.length >= 16 &&
    buffer.length <= MAX_CLIP &&
    buffer.toString("ascii", 4, 8) === "ftyp"
  );
}
