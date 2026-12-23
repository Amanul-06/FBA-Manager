import { X } from "lucide-react";
import { AlertDialog as A, Dialog as D, DropdownMenu as M, Tabs as T } from "radix-ui";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button, Input } from "./basics";

const overlay = "fixed inset-0 z-40 bg-[#0c1a19]/45";

export function Modal({ title, note, wide, onClose, children, footer }: { title: string; note?: ReactNode; wide?: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <D.Root open onOpenChange={(o) => !o && onClose()}>
      <D.Portal>
        <D.Overlay className={overlay} />
        <D.Content onInteractOutside={(e) => e.preventDefault()} {...(note ? {} : { "aria-describedby": undefined })}
          className={cn("fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[94dvh] w-full flex-col rounded-t-xl bg-surface shadow-xl sm:top-[4dvh] sm:bottom-auto sm:max-h-[92dvh] sm:rounded-xl", wide ? "sm:max-w-4xl" : "sm:max-w-xl")}>
          <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-3.5">
            <div><D.Title className="text-lg font-semibold">{title}</D.Title>{note && <D.Description className="mt-0.5 text-sm text-soft">{note}</D.Description>}</div>
            <D.Close asChild><Button variant="ghost" size="icon" aria-label="Close" className="-mr-2"><X /></Button></D.Close>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

interface Ask { title: string; body: ReactNode; action: string; danger?: boolean; /** Word the user must type first */ type?: string }
const Ctx = createContext<(a: Ask) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(Ctx);
/** Lets any screen `await confirm({...})` before something that can't be undone. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [typed, setTyped] = useState("");
  const answer = useRef<(ok: boolean) => void>(() => {});
  const confirm = useCallback((a: Ask) => new Promise<boolean>((ok) => { answer.current = ok; setTyped(""); setAsk(a); }), []);
  const close = (ok: boolean) => { answer.current(ok); setAsk(null); };
  return (
    <Ctx.Provider value={confirm}>
      {children}
      <A.Root open={ask !== null} onOpenChange={(o) => !o && close(false)}>
        <A.Portal>
          <A.Overlay className={cn(overlay, "z-60")} />
          <A.Content className="fixed top-1/2 left-1/2 z-70 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl bg-surface p-5 shadow-xl">
            <A.Title className="text-lg font-semibold">{ask?.title}</A.Title>
            <A.Description asChild><div className="mt-2 text-sm text-soft">{ask?.body}</div></A.Description>
            {ask?.type && <label className="mt-4 block text-sm">Type <b>{ask.type}</b> to continue<Input className="mt-1.5" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus /></label>}
            <div className="mt-5 flex justify-end gap-2">
              <A.Cancel asChild><Button>Cancel</Button></A.Cancel>
              <Button variant={ask?.danger === false ? "primary" : "danger"} disabled={Boolean(ask?.type) && typed !== ask?.type} onClick={() => close(true)}>{ask?.action}</Button>
            </div>
          </A.Content>
        </A.Portal>
      </A.Root>
    </Ctx.Provider>
  );
}

export function Menu({ trigger, items }: { trigger: ReactNode; items: ({ label: ReactNode; icon?: ReactNode; onSelect: () => void; danger?: boolean } | "line" | false)[] }) {
  return (
    <M.Root>
      <M.Trigger asChild>{trigger}</M.Trigger>
      <M.Portal>
        <M.Content align="end" sideOffset={6} className="z-50 min-w-48 rounded-lg border border-line bg-surface p-1 shadow-lg">
          {items.map((i, k) => i === false ? null : i === "line" ? <M.Separator key={k} className="my-1 h-px bg-line" /> : (
            <M.Item key={k} onSelect={i.onSelect} className={cn("flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm outline-none data-highlighted:bg-wash [&_svg]:size-4", i.danger && "text-bad")}>{i.icon}{i.label}</M.Item>
          ))}
        </M.Content>
      </M.Portal>
    </M.Root>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: ReactNode; content: ReactNode }[]; value: string; onChange: (v: string) => void }) {
  return (
    <T.Root value={value} onValueChange={onChange}>
      <T.List className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((t) => <T.Trigger key={t.id} value={t.id} className="-mb-px border-b-2 border-transparent px-3 py-2.5 text-sm font-medium whitespace-nowrap text-soft hover:text-ink focus-visible:outline-offset-[-2px] data-[state=active]:border-brand data-[state=active]:text-ink">{t.label}</T.Trigger>)}
      </T.List>
      {tabs.map((t) => <T.Content key={t.id} value={t.id} className="outline-none">{t.content}</T.Content>)}
    </T.Root>
  );
}
