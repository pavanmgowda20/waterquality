import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/**
 * Demo mode runs entirely in the browser with simulated readings. It switches
 * on automatically when Supabase env vars are missing, or when
 * NEXT_PUBLIC_DEMO_MODE=true is set explicitly.
 */
export const isDemoMode =
  process.env.NEXT_PUBLIC_DEMO_MODE === "true" ||
  !SUPABASE_URL ||
  !SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}
