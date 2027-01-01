// Both values are meant to be public. Access is controlled by the rules in
// supabase/schema.sql. Never put a secret or service_role key here.
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? "https://pakaywlfvfvdekvgyjrp.supabase.co";
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY ?? "sb_publishable_qPJxjRErICxY65TPJsv_Ag_8LNXnNe8";
