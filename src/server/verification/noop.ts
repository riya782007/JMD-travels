import type { Input, VerificationProvider } from "./types";
export class NoopProvider implements VerificationProvider {
  id = "noop";
  displayName = "No provider";
  isSimulated = false;
  async check(phones: Input) {
    return phones.map(({ phoneId }) => ({
      phoneId,
      status: "not_checked" as const,
      evidence: "No verification provider configured",
      checkedAt: new Date().toISOString(),
      providerId: this.id,
    }));
  }
}
