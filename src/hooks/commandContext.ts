// Shared toolkit every command function receives. Hooks just build it and pass it to each action.
import {
  useDialogs, type ChoicesRequest, type ConfirmRequest, type FormRequest, type FormValues, type PromptAnswer, type PromptRequest,
} from "@/context/DialogContext";
import { useRepo, type RepoValue } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import type { Settings } from "@/lib/types";

export interface CommandContext {
  root: string;
  runTask: RepoValue["runTask"];
  confirm: (request: ConfirmRequest) => Promise<boolean>;
  prompt: (request: PromptRequest) => Promise<PromptAnswer | null>;
  choose: (request: ChoicesRequest) => Promise<boolean[] | null>;
  form: (request: FormRequest) => Promise<FormValues | null>;
  settings: Settings;
  repoValue: RepoValue;
}

/** Asks before a git action (fetch, pull, push, stash apply…), unless that is turned off in Settings. */
export function askFirst(ctx: CommandContext, request: ConfirmRequest): Promise<boolean> {
  return ctx.settings.confirmGitActions ? ctx.confirm(request) : Promise.resolve(true);
}

export function useCommandContext(): CommandContext {
  const repoValue = useRepo();
  const { confirm, prompt, choose, form } = useDialogs();
  const { settings } = useSettings();
  return { root: repoValue.repo.root, runTask: repoValue.runTask, confirm, prompt, choose, form, settings, repoValue };
}
