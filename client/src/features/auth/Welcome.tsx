import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Field } from "@/components/form";
import { Button, Check, Input, Loading, Notice } from "@/components/ui/basics";
import { api, ApiError } from "@/lib/api";
import { useData } from "@/lib/data";

/** Sign in, or create the owner account on the very first run. */
export function Welcome() {
  const qc = useQueryClient();
  const status = useData<{ needsSetup: boolean; needsCode: boolean }>("/auth/status");
  const [v, setV] = useState({ name: "", email: "", password: "", code: "", demo: false });
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  if (!status.data) return <main className="mx-auto max-w-md p-8">{status.error ? <Notice tone="bad">{status.error.message}</Notice> : <Loading />}</main>;
  const setup = status.data.needsSetup;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { await api.post(setup ? "/auth/setup" : "/auth/login", setup ? v : { email: v.email, password: v.password }); await qc.resetQueries(); }
    catch (x) { setError(x as ApiError); }
    finally { setBusy(false); }
  };
  const bind = (k: "name" | "email" | "password" | "code") => ({ value: v[k], onChange: (e: any) => setV({ ...v, [k]: e.target.value }) });
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <img src="/icon.svg" alt="" className="mb-5 size-11 rounded-lg" />
        <h1 className="text-2xl font-semibold tracking-tight">{setup ? "Set up your business" : "Sign in"}</h1>
        <p className="mt-1.5 text-sm text-soft">{setup ? "Create the owner account. This screen appears only once." : "Your FBA stock, orders and settlements."}</p>
        <form onSubmit={submit} noValidate className="mt-6 space-y-4 rounded-lg border border-line bg-surface p-5">
          {error && Object.keys(error.fields).length === 0 && <Notice tone="bad">{error.message}</Notice>}
          {setup && <Field label="Your name" error={error?.fields.name}><Input autoComplete="name" {...bind("name")} /></Field>}
          <Field label="Email" error={error?.fields.email}><Input type="email" autoComplete="username" {...bind("email")} /></Field>
          <Field label="Password" error={error?.fields.password} hint={setup ? "At least 10 characters" : undefined}><Input type="password" autoComplete={setup ? "new-password" : "current-password"} {...bind("password")} /></Field>
          {setup && status.data.needsCode && <Field label="Setup code" hint="The SETUP_CODE you chose in your Vercel settings"><Input type="password" autoComplete="off" {...bind("code")} /></Field>}
          {setup && <Check checked={v.demo} onChange={(e) => setV({ ...v, demo: e.target.checked })} label="Start with sample data" hint="Lets you try everything first. You can clear it later in Settings." />}
          <Button type="submit" variant="primary" size="md" busy={busy} className="w-full">{setup ? (busy && v.demo ? "Adding sample data" : "Create account") : "Sign in"}</Button>
        </form>
      </div>
    </main>
  );
}
