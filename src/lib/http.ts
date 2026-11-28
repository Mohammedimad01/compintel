import { NextResponse } from "next/server";
import { ProviderError } from "@/lib/providers/types";
import { GatewayError } from "@/lib/services/gateway";

/** OpenAI-style error envelope. Never echoes secrets or upstream auth headers. */
export function apiError(status: number, message: string, type = "invalid_request_error") {
  return NextResponse.json({ error: { message, type } }, { status });
}

export function handleApiError(e: unknown) {
  if (e instanceof GatewayError) return apiError(e.status, e.message, e.code);
  if (e instanceof ProviderError) return apiError(e.status && e.status < 500 && e.status !== 401 ? e.status : 502, e.message.replace(/sk-[A-Za-z0-9_-]+/g, "sk-***"), "upstream_error");
  console.error("unhandled api error", (e as Error)?.message);
  return apiError(500, "internal error", "server_error");
}
