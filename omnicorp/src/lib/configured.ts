export const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
/** False on a site that was published without a database. Then only the public website is shown. */
export const configured = !!url && !!key;
