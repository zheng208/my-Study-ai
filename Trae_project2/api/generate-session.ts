import { SCORING_VERSION } from "../shared/contracts/domain";
import { createGenerateSessionHandler } from "../server/http/generate-session-handler";
import { readLlmEnv } from "../server/llm/env";
import { PROMPT_VERSION } from "../server/llm/prompt-builder";
import { createOpenAiCompatibleProvider } from "../server/llm/provider";
import { createRateLimiter } from "../server/security/rate-limit";

const llmConfig = readLlmEnv(process.env);
const provider = llmConfig ? createOpenAiCompatibleProvider(llmConfig) : null;
const limiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

export default createGenerateSessionHandler({
  provider,
  limiter,
  scoringVersion: SCORING_VERSION,
  promptVersion: PROMPT_VERSION,
  requestTimeoutMs: llmConfig?.timeoutMs,
});

export const config = { runtime: "edge", maxDuration: 60 };
