
const SUPABASE_URL = "https://qskjagphxbrshueoxgcn.supabase.co";

const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_OMmhv1TR4rBv49MeOHzpCg_42SlcLQi";

window.supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);
