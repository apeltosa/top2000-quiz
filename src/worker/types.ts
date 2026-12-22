import type { AiJudgeBinding } from "./services/ai-judge.ts";

export type AppBindings = Omit<Env, "AI"> & {
  AI?: AiJudgeBinding;
};

export interface AppDeps {
  now?: () => Date;
  fetchLiveFeed?: typeof fetch;
}
