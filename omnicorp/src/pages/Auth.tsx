import { type ReactNode, useState } from "react";
import { DEPARTMENTS } from "@engine/departments/index.ts";
import { Button, Field, Form, Problem } from "../components/ui.tsx";
import { supabase } from "../lib/supabase.ts";
import { ThemeButton, useTheme } from "../lib/theme.tsx";
import { Core } from "../nexus/Core.tsx";

const home = () => location.origin + location.pathname;
function Frame({ children }: { children: ReactNode }) {
  const { dark } = useTheme();
  if (dark) return <div className="grid min-h-screen lg:grid-cols-[1.35fr_1fr]"><div className="relative flex min-h-72 flex-col"><a href="#/" className="absolute left-6 top-6 z-10 text-lg font-semibold sm:left-10">NEXUS <span className="font-normal text-soft">by OmniCorp AI</span></a><div className="relative flex-1"><div className="absolute inset-0 lg:inset-y-8"><Core nodes={Object.fromEntries(DEPARTMENTS.map((d) => [d.slug, "lit" as const]))} label="AI core with 20 departments around it" /></div></div><h1 className="px-6 pb-8 text-center text-3xl font-semibold sm:text-4xl">One command. An entire company.</h1></div>
    <div className="flex items-center justify-center border-line px-6 pb-10 lg:border-l lg:py-10"><div className="w-full max-w-sm"><div className="holo p-6 sm:p-8">{children}</div><ThemeButton className="mt-4 text-sm text-soft hover:text-ink" /></div></div></div>;
  return <div className="min-h-screen lg:grid lg:grid-cols-[1.1fr_1fr]">
    <div className="bg-navy px-6 py-10 text-white sm:px-12 lg:flex lg:flex-col lg:justify-between lg:py-14">
      <p className="flex items-center gap-2.5 text-lg font-semibold"><img src="./icon.svg" alt="" className="size-8 rounded-md ring-1 ring-navy-3" />OmniCorp AI</p>
      <div className="mt-8 lg:mt-0"><h1 className="max-w-md text-4xl font-semibold leading-[1.1] tracking-tight sm:text-5xl">One command. An entire company.</h1><p className="mt-4 max-w-md text-lg text-mist">Write what you want to achieve. The departments it needs share the work, check each other and hand you one report.</p></div>
      <ul className="mt-10 hidden grid-cols-4 gap-px overflow-hidden rounded-md bg-navy-3/60 lg:grid" aria-label="The 20 departments">{DEPARTMENTS.map((d) => <li key={d.id} className="bg-navy px-3 py-2.5 text-sm leading-snug text-mist">{d.name}</li>)}</ul>
    </div>
    <div className="flex items-center px-6 py-10 sm:px-12"><div className="w-full max-w-sm">{children}</div></div></div>;
}
export function Auth({ admin }: { admin?: boolean }) {
  const [mode, setMode] = useState<"in" | "up" | "reset">("in"), [email, setEmail] = useState(""), [password, setPassword] = useState(""), [name, setName] = useState(""), [error, setError] = useState(""), [info, setInfo] = useState(""), [busy, setBusy] = useState(false);
  const go = (m: typeof mode) => { setMode(m); setError(""); setInfo(""); };
  const submit = async () => {
    setError(""); setInfo("");
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Enter a valid e-mail address.");
    if (mode !== "reset" && password.length < 8) return setError("The password has at least 8 characters.");
    if (mode === "up" && !name.trim()) return setError("Enter your name.");
    setBusy(true);
    const r = mode === "in" ? await supabase.auth.signInWithPassword({ email, password }) : mode === "up" ? await supabase.auth.signUp({ email, password, options: { data: { full_name: name.trim() }, emailRedirectTo: home() } }) : await supabase.auth.resetPasswordForEmail(email, { redirectTo: home() });
    setBusy(false);
    if (r.error) setError(r.error.message === "Invalid login credentials" ? "The e-mail address or password is wrong." : r.error.message);
    else if (mode === "up" && !(r.data as { session: unknown }).session) setInfo("Open the link we sent to your e-mail address to finish.");
    else if (mode === "reset") setInfo("If this address has an account, a link to set a new password is on its way.");
  };
  return <Frame><h2 className="text-2xl font-semibold">{mode === "in" ? (admin ? "Administrator sign-in" : "Sign in") : mode === "up" ? "Create your account" : "Reset your password"}</h2>
    <Form className="mt-6 space-y-3" onSubmit={submit}>
      {mode === "up" && <Field label="Your name"><input className="input" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></Field>}
      <Field label="E-mail"><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      {mode !== "reset" && <Field label="Password" hint={mode === "up" ? "At least 8 characters" : undefined}><input className="input" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
      {error && <Problem error={error} />}{info && <p role="status" className="rounded-md bg-green-tint px-4 py-3 text-green">{info}</p>}
      <Button kind="primary" type="submit" busy={busy} className="w-full">{mode === "in" ? "Sign in" : mode === "up" ? "Create account" : "Send link"}</Button>
    </Form>
    {mode === "up" && <p className="mt-5 text-sm text-soft">By creating an account you accept the <a className="link" href="#/terms">terms</a> and the <a className="link" href="#/privacy">privacy notice</a>.</p>}<div className="mt-3 flex flex-wrap justify-between gap-3">{mode === "in" ? <><button type="button" className="link" onClick={() => go("up")}>Create an account</button><button type="button" className="link" onClick={() => go("reset")}>Forgot your password?</button></> : <button type="button" className="link" onClick={() => go("in")}>Back to sign in</button>}</div></Frame>;
}
export function NewPassword({ done }: { done: () => void }) {
  const [password, setPassword] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  return <Frame><h2 className="text-2xl font-semibold">Set a new password</h2><Form className="mt-6 space-y-3" onSubmit={async () => { if (password.length < 8) return setError("Use at least 8 characters."); setBusy(true); const { error } = await supabase.auth.updateUser({ password }); setBusy(false); if (error) setError(error.message); else done(); }}><Field label="New password" hint="At least 8 characters"><input className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>{error && <Problem error={error} />}<Button kind="primary" type="submit" busy={busy}>Save password</Button></Form></Frame>;
}
