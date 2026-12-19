const LOCAL_AUTH_FALLBACK = "http://127.0.0.1:54321";
const UNCONFIGURED_KEY = "escapade-auth-not-configured";

export function isUsableSupabaseConfiguration(url: string | undefined, anonKey: string | undefined): boolean {
  if (!url?.trim() || !anonKey?.trim() || anonKey.trim() === "placeholder-anon-key") return false;

  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return false;
    if (parsed.hostname === "placeholder.supabase.co") return false;
    if (parsed.protocol === "https:") return true;
    return parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]", "::1"].includes(parsed.hostname);
  } catch {
    return false;
  }
}

export function readSupabaseConfiguration() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (isUsableSupabaseConfiguration(url, anonKey)) return { url: url!, anonKey: anonKey!, configured: true };
  return { url: LOCAL_AUTH_FALLBACK, anonKey: UNCONFIGURED_KEY, configured: false };
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return isUsableSupabaseConfiguration(url, anonKey);
}

export const rejectUnconfiguredSupabaseFetch: typeof fetch = async () => {
  throw new Error("Supabase Auth is not configured");
};
