// Values exchanged by the GitHub sign-in (OAuth Device Flow) commands.
import type { Account } from "@/lib/types";

/** Code received from GitHub sign-in (Device Flow). The user enters userCode at verificationUri. */
export interface DeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
}

/** Reply to an approval poll. When done, the token is already stored in git and the account added to the account list. */
export type SignInPoll =
  | { state: "pending" }
  | { state: "slowDown"; interval: number }
  | { state: "expired" }
  | { state: "denied" }
  | { state: "done"; username: string; accounts: Account[] };
