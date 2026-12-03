const PRO_HOST = "pro.taplytap.io";
const PRO_LOCAL_HOST = /^pro\.localhost:\d{1,5}$/;

export function isProHost(host: string | null): boolean {
  if (!host) return false;
  const normalized = host.toLowerCase();
  return normalized === PRO_HOST || PRO_LOCAL_HOST.test(normalized);
}

export function proRewritePath(host: string | null, pathname: string): string | null {
  return isProHost(host) && pathname === "/" ? "/pro" : null;
}
