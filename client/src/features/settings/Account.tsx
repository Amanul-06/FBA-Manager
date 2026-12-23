import { useState } from "react";
import { Field } from "@/components/form";
import { Button, Card, Facts, Input } from "@/components/ui/basics";
import { api, type ApiError } from "@/lib/api";
import { useChange } from "@/lib/data";
import type { User } from "@/lib/types";

export function Account({ me }: { me: User }) {
  const [v, setV] = useState({ current: "", next: "" });
  const save = useChange((b) => api.post("/auth/password", b), "Password changed. Other devices are signed out.");
  const err = (save.error as ApiError | null)?.fields ?? {};
  return (
    <div className="space-y-4">
      <Card title="Signed in as"><Facts items={[["Name", me.name], ["Email", me.email], ["Role", me.role.charAt(0) + me.role.slice(1).toLowerCase()]]} /></Card>
      <Card title="Change password"><form className="max-w-sm space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(v, { onSuccess: () => setV({ current: "", next: "" }) }); }}>
        <Field label="Current password" error={err.current}><Input type="password" autoComplete="current-password" value={v.current} onChange={(e) => setV({ ...v, current: e.target.value })} /></Field>
        <Field label="New password" error={err.next} hint="At least 10 characters"><Input type="password" autoComplete="new-password" value={v.next} onChange={(e) => setV({ ...v, next: e.target.value })} /></Field>
        <Button type="submit" variant="primary" busy={save.isPending} disabled={!v.current || !v.next}>Change password</Button>
      </form></Card>
    </div>
  );
}
