/** Preserve the decimal spelling accepted by saved analytics IP exclusions. */
export function normalizeExcludedIPv4(address: string): string {
  const match = /^(\d{1,3}(?:\.\d{1,3}){3})(\/\d+)?$/.exec(address);
  if (!match) return address;

  const [, ip, cidr = ""] = match;
  const octets = ip.split(".").map(octet => Number(octet));
  return octets.join(".") + cidr;
}
