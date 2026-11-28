import Ajv from "ajv";

const ajv = new Ajv({ allErrors: true, strict: false });
const cache = new Map<string, ReturnType<typeof ajv.compile>>();

export function validateSchema(schema: object, value: unknown): { valid: boolean; errors: string[] } {
  const key = JSON.stringify(schema);
  let v = cache.get(key);
  if (!v) { v = ajv.compile(schema); cache.set(key, v); }
  const valid = v(value) as boolean;
  return { valid, errors: valid ? [] : (v.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? "invalid"}`) };
}
