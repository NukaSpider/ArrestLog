const NAME = "arrestlog_agency";
const YEAR = 60 * 60 * 24 * 365;

export function readCookie(name = NAME) {
  const parts = document.cookie ? document.cookie.split("; ") : [];
  for (const part of parts) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index) !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1));
    } catch {
      return null;
    }
  }
  return null;
}

export function writeCookie(value, name = NAME) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${YEAR}; Path=/; SameSite=Lax${secure}`;
}
