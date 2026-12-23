import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { api } from "@/lib/api";
import { useCanEdit, useChange } from "@/lib/data";
import { Button } from "./ui/basics";
import { Menu, useConfirm } from "./ui/overlays";

/** Asks first, then deletes. The server refuses when other records depend on it. */
export function useDelete() {
  const confirm = useConfirm();
  const change = useChange(({ path }: { path: string }) => api.del(path));
  return async (path: string, name: string, body: ReactNode = "This changes your stock and profit figures. A copy stays in Activity.") => {
    if (!(await confirm({ title: `Delete ${name}?`, body, action: "Delete" }))) return false;
    try { await change.mutateAsync({ path }); return true; } catch { return false; }
  };
}

export function RowMenu({ name, path, onEdit, extra = [], body }: { name: string; path: string; onEdit?: () => void; extra?: ({ label: string; icon?: ReactNode; onSelect: () => void } | false)[]; body?: ReactNode }) {
  const del = useDelete();
  if (!useCanEdit()) return null;
  return <Menu trigger={<Button variant="ghost" size="icon" className="-my-1.5 size-8" aria-label={`Actions for ${name}`}><MoreHorizontal /></Button>} items={[onEdit ? { label: "Edit", icon: <Pencil />, onSelect: onEdit } : false, ...extra, "line", { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => void del(path, name, body) }]} />;
}
