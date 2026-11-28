"use client";
import { useActionState } from "react";
import { Submit, CopyButton } from "@/components/client";
import { Input, Label, Select, Textarea } from "@/components/ui";

type Action = (prev: unknown, f: FormData) => Promise<{ message?: string; key?: string }>;

export function ImportForm({ action, tasks }: { action: Action; tasks: { id: string; name: string }[] }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label>Task</Label><Select name="task_id" required>{tasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></div>
        <div><Label hint="JSONL or CSV">File</Label><Input type="file" name="file" accept=".jsonl,.json,.csv,.txt" /></div>
      </div>
      <div>
        <Label hint={'or paste JSONL: {"messages":[…],"output":"…","expected":"…"} or {"input":"…","output":"…"}'}>Paste</Label>
        <Textarea name="text" rows={3} placeholder='{"input":"Where is my order ORD-123456?","output":"{...}","expected":"{...}"}' />
      </div>
      <div className="flex items-center gap-3"><Submit size="sm">Import traces</Submit>{state?.message && <span className="text-sm text-[var(--color-muted)]">{state.message}</span>}</div>
    </form>
  );
}

export function CreateKeyForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-3">
      <div className="flex gap-2"><Input name="name" placeholder="Key name, e.g. backend-prod" /><Submit size="md">Create key</Submit></div>
      {state?.key && (
        <div className="rounded-md border border-[var(--color-accent)] bg-[var(--color-accent-soft)] p-3 text-sm">
          <div className="mb-1 font-medium">Copy this key now. It won't be shown again.</div>
          <div className="flex items-center gap-2"><code className="break-all text-xs">{state.key}</code><CopyButton text={state.key} /></div>
        </div>
      )}
    </form>
  );
}
