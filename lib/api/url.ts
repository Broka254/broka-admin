const PRODUCTION_BROKA_API_URL = "https://api.production.broka.co.ke";
const RETIRED_API_HOSTS = new Set(["api.broka.co.ke"]);

export function resolveBrokaApiUrl(configured = process.env.BROKA_API_URL): string {
  const raw = configured?.trim();
  if (!raw) return PRODUCTION_BROKA_API_URL;
  try {
    const parsed = new URL(raw);
    if (RETIRED_API_HOSTS.has(parsed.hostname.toLowerCase())) {
      return PRODUCTION_BROKA_API_URL;
    }
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return raw.replace(/\/$/, "");
  }
}
