/* PriceScope settings.
   The live site uses the Supabase project below. Inside the Claude preview (artifact) the site stays in
   test mode, so the preview never touches real customer data. Only public values belong here:
   the anon key is meant to be public; secret keys live in Supabase → Edge Functions → Secrets. */
(() => {
  const framed = (() => { try{ return window.top !== window; }catch{ return true; } })();
  const preview = framed || /(^|\.)claude\.ai$|claudeusercontent|claude\.site/.test(location.hostname) || /[?&]test=1\b/.test(location.search);
  window.PS_CONFIG = {
    supabaseUrl: preview ? '' : 'https://ywqpeawizntolifjddud.supabase.co',
    supabaseAnonKey: preview ? '' : 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inl3cXBlYXdpem50b2xpZmpkZHVkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3NjY3OTYsImV4cCI6MjExMzM0Mjc5Nn0.ZjIwhX5gMlGNjP12gw2wR7UJmWkEtqaMikOpaRKswH4',
    vapidPublicKey: '',     // phone alarms: add the public VAPID key here and the private one as a Supabase secret
    appUrl: '',             // optional: the address the Windows program opens (default: this website's address)
    previewUrl: 'https://claude.ai/artifact/MA7trQAQ7HMWn2vLeaCbd1',
    siteName: 'PriceScope'
  };
})();
