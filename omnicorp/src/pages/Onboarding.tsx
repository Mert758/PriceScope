import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Form, Problem } from "../components/ui.tsx";
import { CompanyFields, type CompanyForm, EMPTY_COMPANY } from "../components/CompanyFields.tsx";
import { PLAN, planPrice, useAccount, useSiteInfo } from "../lib/account.tsx";
import { call, get, supabase } from "../lib/supabase.ts";

export function Onboarding({ onOpen, hasCompany }: { onOpen: (id: string) => Promise<void>; hasCompany: boolean }) {
  const [f, setF] = useState<CompanyForm>(EMPTY_COMPANY), [error, setError] = useState(""), [busy, setBusy] = useState(""), nav = useNavigate();
  const invites = useQuery({ queryKey: ["invites"], queryFn: () => get<{ id: string; company_name: string; role: string }[]>(supabase.rpc("my_invitations")) });
  const run = async (key: string, f: () => Promise<string>) => { setBusy(key); setError(""); try { const id = await f(); nav("/"); await onOpen(id); } catch (e) { setError((e as Error).message); } setBusy(""); };
  const acc = useAccount().data, site = useSiteInfo().data;
  return <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
    <div className="flex justify-between"><p className="flex items-center gap-2.5 font-semibold"><img src="./icon.svg" alt="" className="size-7" />OmniCorp AI</p><button type="button" className="link" onClick={() => hasCompany ? nav("/") : supabase.auth.signOut()}>{hasCompany ? "Back" : "Sign out"}</button></div>
    <h1 className="mt-10 text-3xl font-semibold tracking-tight">Which company do you want to run?</h1>
    {error && <div className="mt-5"><Problem error={error} /></div>}
    {acc && !acc.open && <div className="mt-6 rounded-md bg-amber-tint p-5 text-amber"><h2 className="font-semibold">Your access has ended</h2><p className="mt-1">Choose a plan to create a company. {site?.selling ? "You pay in our shop, with the e-mail address of this account." : "Payment is not open yet. Please write to us."}</p><div className="mt-3 flex flex-wrap gap-2">{site?.plans.filter((p) => p.shop).map((p) => <Button key={p.id} busy={busy === p.id} onClick={() => { setBusy(p.id); call<{ url: string }>("platform", { action: "buy", plan: p.id }).then((r) => { location.href = r.url; }, (e: Error) => { setError(e.message); setBusy(""); }); }}>{PLAN[p.id]}, {planPrice(p)} a month</Button>)}</div></div>}
    {!!invites.data?.length && <div className="mt-6 rounded-md bg-tint p-5"><h2 className="font-semibold">You are invited</h2>{invites.data.map((i) => <div key={i.id} className="mt-2 flex flex-wrap items-center justify-between gap-3"><span>{i.company_name} as {i.role}</span><Button kind="primary" busy={busy === i.id} onClick={() => run(i.id, async () => get<string>(supabase.rpc("accept_invitation", { p_id: i.id })))}>Join {i.company_name}</Button></div>)}</div>}
    <div className="mt-8 grid gap-10 md:grid-cols-[1.4fr_1fr]">
      <Form onSubmit={() => f.name.trim() ? run("new", async () => get<string>(supabase.rpc("create_company", { p_name: f.name, p_industry: f.industry, p_size: f.size, p_country: f.country, p_currency: f.currency, p_time_zone: f.time_zone }))) : setError("Enter a company name.")}><h2 className="mb-4 text-lg font-semibold">Create your company</h2><CompanyFields value={f} onChange={setF} /><Button kind="primary" type="submit" className="mt-5" busy={busy === "new"} disabled={!!busy}>Create company</Button></Form>
      <div className="rounded-md bg-navy p-6 text-white"><h2 className="text-lg font-semibold">Or look around first</h2><p className="mt-2 text-mist">NOVATECH is a fictional electronics company with sample figures in all 20 departments. Send it a command and watch the departments work.</p><Button kind="light" className="mt-5" busy={busy === "demo"} disabled={!!busy} onClick={() => run("demo", async () => (await call<{ company_id: string }>("orchestrator", { action: "demo" })).company_id)}>Open the demo company</Button></div>
    </div></div>;
}
