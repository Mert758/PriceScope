const env = import.meta.env;
/** Public settings only. The publishable key is meant for browsers; secrets live in the server functions. */
export const SUPABASE_URL: string = env.VITE_SUPABASE_URL ?? "";
export const SUPABASE_KEY: string = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
export const CONNECTED = !!SUPABASE_URL && !!SUPABASE_KEY;
/** Shown in the footer and legal pages once filled in. */
export const COMPANY = { name: env.VITE_COMPANY_NAME ?? "", address: env.VITE_COMPANY_ADDRESS ?? "", email: env.VITE_COMPANY_EMAIL ?? "", register: env.VITE_COMPANY_REGISTER ?? "" };
