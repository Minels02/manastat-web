import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || "https://ihcsodtizmkwhzkzmbxk.supabase.co";

export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_jXML1u1eUjEtCTqjLwukgQ_YspJOh1S";

export const SCANNER_HTTP_BASE = "https://manastat-scanner-server.onrender.com";
export const SCANNER_WS_URL = "wss://manastat-scanner-server.onrender.com/ws/scan";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);