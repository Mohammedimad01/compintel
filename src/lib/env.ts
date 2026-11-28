/** Centralised, lazily-read environment. Never log values from here. */
export const env = {
  get databaseUrl() {
    const v = process.env.DATABASE_URL;
    if (!v) throw new Error("DATABASE_URL is not set (see .env.example)");
    return v;
  },
  get supabaseUrl() { return process.env.NEXT_PUBLIC_SUPABASE_URL || ""; },
  get supabaseKey() { return process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ""; },
  get supabaseServiceKey() { return process.env.SUPABASE_SERVICE_ROLE_KEY || ""; },
  get supabaseAuthEnabled() { return Boolean(this.supabaseUrl && this.supabaseKey); },
  get allowDevLogin() { return process.env.ALLOW_DEV_LOGIN === "true"; },
  get demoOffline() { return process.env.DEMO_OFFLINE === "true"; },
  get sessionSecret() { return process.env.SESSION_SECRET || ""; },
  get encryptionKey() { return process.env.ENCRYPTION_KEY || ""; },
  get cronSecret() { return process.env.CRON_SECRET || ""; },
  get appUrl() { return process.env.APP_URL || "http://localhost:3000"; },
  providerKey(provider: string): string | undefined {
    const map: Record<string, string | undefined> = {
      openai: process.env.OPENAI_API_KEY,
      anthropic: process.env.ANTHROPIC_API_KEY,
      together: process.env.TOGETHER_API_KEY,
      fireworks: process.env.FIREWORKS_API_KEY,
      gemini: process.env.GEMINI_API_KEY,
    };
    return map[provider] || undefined;
  },
};
