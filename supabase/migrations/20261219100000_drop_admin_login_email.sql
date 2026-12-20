-- the admin's e-mail is no longer looked up from the browser (the admin-login Edge Function does it on the server)
drop function if exists public.admin_login_email(text);
