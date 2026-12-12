import type { Network } from "../../domain/model";
export type Input = { phoneId: string; e164: string }[];
export type VerificationResult = {
  phoneId: string;
  status: Network;
  evidence: string;
  checkedAt: string;
  providerId: string;
};
export interface VerificationProvider {
  id: string;
  displayName: string;
  isSimulated: boolean;
  check(phones: Input): Promise<VerificationResult[]>;
}
