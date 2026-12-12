import { MockProvider } from "./mock";
import { NoopProvider } from "./noop";
export function provider(
  env: Record<string, string | undefined> = process.env,
) {
  if (!env.VERIFICATION_PROVIDER || env.VERIFICATION_PROVIDER === "noop")
    return new NoopProvider();
  if (
    env.VERIFICATION_PROVIDER === "mock" &&
    (env.DATA_BACKEND === "memory" || env.NODE_ENV === "test")
  )
    return new MockProvider();
  throw Error(
    "Invalid VERIFICATION_PROVIDER. Use noop or mock (memory and tests only).",
  );
}
