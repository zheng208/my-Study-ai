import { healthResponseSchema } from "../shared/contracts/api";
import { SCORING_VERSION } from "../shared/contracts/domain";
import { readLlmEnv } from "../server/llm/env";
import { PROMPT_VERSION } from "../server/llm/prompt-builder";

export function GET(): Response {
  const body = healthResponseSchema.parse({
    ok: true,
    buildVersion: process.env.APP_BUILD_VERSION?.trim() || "dev",
    promptVersion: PROMPT_VERSION,
    scoringVersion: SCORING_VERSION,
    modelConfigured: readLlmEnv(process.env) !== null,
    timestamp: new Date().toISOString(),
  });

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export const config = { runtime: "edge" };
