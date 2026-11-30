// Fake GitHub sign-in for the dev server. Approved after two "pending" polls.
// Set window.__mockSignIn = "denied" | "expired" | "off" in the console to simulate denied, expired, or no client ID.
import { demoAccounts } from "@/dev/fixtures";
import type { Account } from "@/lib/types";

type Args = Record<string, unknown>;
const mode = () => (window as unknown as { __mockSignIn?: string }).__mockSignIn ?? "";
let polls = 0;

export const signInHandlers: Record<string, (args: Args) => unknown> = {
  github_sign_in_ready: () => mode() !== "off",
  github_sign_in_start: () => {
    polls = 0;
    return { deviceCode: "mock-device", userCode: "WDJB-MJHT", verificationUri: "https://github.com/login/device", expiresIn: 900, interval: 1 };
  },
  github_sign_in_poll: () => {
    if (++polls < 3) return { state: "pending" };
    if (mode() === "denied" || mode() === "expired") return { state: mode() };
    const added: Account = { provider: "github", host: "github.com", username: "octo-minji" };
    return { state: "done", username: added.username, accounts: [...demoAccounts, added] };
  },
};
