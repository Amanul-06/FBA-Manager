import { useState } from "react";
import { Loading, PageHead } from "@/components/ui/basics";
import { Tabs } from "@/components/ui/overlays";
import { useMe, useSettings } from "@/lib/data";
import { Account } from "./Account";
import { DataSafety } from "./DataSafety";
import { General } from "./General";
import { Labels } from "./Labels";
import { MoneyRules } from "./MoneyRules";

export function Settings() {
  const [tab, setTab] = useState("general");
  const s = useSettings();
  const me = useMe();
  if (!s || !me) return <Loading />;
  const owner = me.role === "OWNER";
  return (
    <div className="max-w-3xl">
      <PageHead title="Settings" />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: "general", label: "General", content: <General s={s} owner={owner} /> }, { id: "rules", label: "Money rules", content: <MoneyRules s={s} owner={owner} /> }, { id: "labels", label: "Status names", content: <Labels s={s} owner={owner} /> },
        ...(owner ? [{ id: "data", label: "Backup & data", content: <DataSafety /> }] : []), { id: "account", label: "Account", content: <Account me={me} /> },
      ]} />
    </div>
  );
}
