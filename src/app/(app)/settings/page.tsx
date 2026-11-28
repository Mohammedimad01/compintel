import { requireUser } from "@/lib/auth/session";
import { asUser } from "@/lib/db";
import { env } from "@/lib/env";
import { snippets } from "@/lib/snippets";
import { createKeyAction, revokeKeyAction, saveProviderKeyAction } from "../actions";
import { CreateKeyForm } from "@/components/forms";
import { Submit } from "@/components/client";
import { Badge, Card, CardBody, CardHeader, Code, Input, Label, PageHeader, Select, Table, Td, Th } from "@/components/ui";
import { ago } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function Settings() {
  const u = await requireUser();
  const { keys, creds } = await asUser(u.id, async (tx) => ({
    keys: await tx<{ id: string; name: string; prefix: string; created_at: Date; last_used_at: Date | null; revoked_at: Date | null }[]>`select id, name, prefix, created_at, last_used_at, revoked_at from api_keys order by created_at desc`,
    creds: await tx<{ provider: string; created_at: Date }[]>`select provider, created_at from provider_credentials order by provider`,
  }));
  const platform = ["openai", "anthropic", "together", "fireworks", "gemini"].filter((p) => env.providerKey(p));
  return (
    <>
      <PageHeader title="Settings & keys" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Gateway API keys" description="Stored as SHA-256 hashes. The full key is shown once." />
          <CardBody><CreateKeyForm action={createKeyAction} /></CardBody>
          <Table>
            <thead><tr><Th>Name</Th><Th>Prefix</Th><Th>Last used</Th><Th /></tr></thead>
            <tbody>{keys.map((k) => (
              <tr key={k.id}>
                <Td>{k.name}</Td><Td className="font-mono text-xs">{k.prefix}…</Td>
                <Td className="text-xs text-[var(--color-muted)]">{k.last_used_at ? ago(k.last_used_at) : "never"}</Td>
                <Td>{k.revoked_at ? <Badge tone="bad">revoked</Badge> : <form action={revokeKeyAction}><input type="hidden" name="id" value={k.id} /><Submit size="sm" variant="ghost" confirm="Revoke this key?">Revoke</Submit></form>}</Td>
              </tr>
            ))}</tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title="Model provider keys (bring your own)" description="Encrypted at rest with AES-256-GCM. Never shown again, never logged." />
          <CardBody className="space-y-4">
            <form action={saveProviderKeyAction} className="flex flex-wrap items-end gap-2">
              <div><Label>Provider</Label><Select name="provider"><option>openai</option><option>together</option><option>anthropic</option><option>fireworks</option><option>gemini</option></Select></div>
              <div className="min-w-56 flex-1"><Label>API key</Label><Input name="key" type="password" autoComplete="off" required /></div>
              <Submit>Save</Submit>
            </form>
            <div className="text-sm">Saved: {creds.length ? creds.map((c) => <Badge key={c.provider} tone="good" className="mr-1">{c.provider}</Badge>) : <span className="text-[var(--color-muted)]">none</span>}</div>
            <div className="text-sm">Platform keys configured: {platform.length ? platform.map((p) => <Badge key={p} className="mr-1">{p}</Badge>) : <span className="text-[var(--color-muted)]">none (simulation only)</span>}</div>
            {env.demoOffline && <p className="text-sm text-[var(--color-warn)]">DEMO_OFFLINE=true: real providers are disabled.</p>}
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Quickstart: cURL" description="Use mock/frontier-sim to try the gateway without any provider key. Feedback: POST /api/v1/feedback with the x-oyi-trace-id response header." />
          <CardBody><Code>{snippets(env.appUrl).curl}</Code></CardBody>
        </Card>
      </div>
    </>
  );
}
