const documentPolicy = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";

export function browserContentPolicy(nonce?: string) {
  if (process.env.NODE_ENV !== "production") return documentPolicy;
  const origins = ["'self'"];
  const configuredAuth = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (configuredAuth) {
    const url = new URL(configuredAuth);
    if (!["http:", "https:"].includes(url.protocol) || !/^[\w.:[\]-]+$/.test(url.hostname)) {
      throw new Error("Invalid browser authentication origin");
    }
    origins.push(url.origin);
  }
  if (process.env.NEXT_PUBLIC_ESCAPADE_WEATHER_ENABLED === "true") origins.push("https://api.open-meteo.com");
  const scripts = nonce ? `'self' 'nonce-${nonce}'` : "'none'";
  return documentPolicy + "; connect-src " + origins.join(" ") + "; script-src " + scripts + "; script-src-attr 'none'";
}
