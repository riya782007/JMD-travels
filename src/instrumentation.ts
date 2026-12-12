import { config } from "./server/security";
import { provider } from "./server/verification/registry";
export function register() {
  config();
  provider();
}
