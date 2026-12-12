import type { Input, VerificationProvider } from "./types";
const statuses = [
  "active",
  "active",
  "active",
  "active",
  "unreachable",
  "unreachable",
  "inactive",
  "inactive",
  "unknown",
  "not_checked",
] as const;
export class MockProvider implements VerificationProvider {
  id = "mock";
  displayName = "SIMULATED";
  isSimulated = true;
  async check(phones: Input) {
    return phones.map(({ phoneId, e164 }) => ({
      phoneId,
      status: statuses[Number(e164.at(-1))],
      evidence: "SIMULATED – mock provider, not a real check",
      checkedAt: new Date().toISOString(),
      providerId: this.id,
    }));
  }
}
