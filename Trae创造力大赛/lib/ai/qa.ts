import OpenAI from "openai";
import { z } from "zod";
import {
  LlmNotConfiguredError,
  LlmOutputError,
  LlmRequestError,
  SourceInvalidError,
} from "./concepts";

const qaSchema = z.object({
  answer: z.string().trim().min(1).max(1200),
  coverage: z.enum(["full", "partial", "none"]),
  claims: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(500),
        sourceIds: z.array(z.string().trim().min(1)).min(1).max(4),
      }),
    )
    .max(6),
});

export type QaGeneration = z.infer<typeof qaSchema>;

export type QaSourceContext = {
  id: string;
  label: string;
  text: string;
};

function createClient(): OpenAI {
  const apiKey = process.env.LLM_API_KEY?.trim();

  if (!apiKey) {
    throw new LlmNotConfiguredError();
  }

  return new OpenAI({
    apiKey,
    baseURL: process.env.LLM_BASE_URL?.trim() || undefined,
    timeout: 45_000,
    maxRetries: 0,
  });
}

function parseJson(content: string): unknown {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  try {
    return JSON.parse(cleaned);
  } catch {
    throw new LlmOutputError();
  }
}

function buildMaterialBlock(sources: QaSourceContext[]): string {
  return sources
    .map(
      (source) =>
        `[来源 ID: ${source.id}] ${source.label}\n${source.text
          .replace(/\s+/g, " ")
          .slice(0, 1200)}`,
    )
    .join("\n\n");
}

export function validateQaSources(
  generation: QaGeneration,
  sources: QaSourceContext[],
): QaGeneration {
  const validIds = new Set(sources.map((source) => source.id));
  const claims = generation.claims
    .map((claim) => ({
      ...claim,
      sourceIds: Array.from(
        new Set(
          claim.sourceIds
            .map((sourceId) => sourceId.trim())
            .filter((sourceId) => validIds.has(sourceId)),
        ),
      ),
    }))
    .filter((claim) => claim.sourceIds.length > 0);

  if (generation.coverage === "none") {
    return { ...generation, claims: [] };
  }

  if (claims.length === 0) {
    throw new SourceInvalidError();
  }

  return { ...generation, claims };
}

const SYSTEM_PROMPT = `你是课程助教。请只根据用户提供的课程材料回答问题。

要求：
1. 每个事实性结论都必须能追溯到材料中的来源 ID。
2. sourceIds 只能使用材料中标注的“来源 ID”，不能编造。
3. 如果材料不足以回答，coverage 设为 none，claims 返回空数组，不要生成事实性正文。
4. 不要生成材料中没有的页码、URL 或引用标题。
5. 只返回 JSON，不要 Markdown 代码块。

JSON 结构：
{"answer":"回答正文","coverage":"full","claims":[{"text":"事实性结论","sourceIds":["来源 ID"]}]}`;

export async function generateQaAnswer(input: {
  question: string;
  sources: QaSourceContext[];
}): Promise<QaGeneration> {
  const model = process.env.LLM_MODEL?.trim();

  if (!model) {
    throw new LlmNotConfiguredError();
  }

  const client = createClient();
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const completion = await client.chat.completions.create({
        model,
        temperature: 0.1,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: `问题：${input.question}

课程材料：
${buildMaterialBlock(input.sources)}`,
          },
        ],
      });
      const content = completion.choices[0]?.message?.content;

      if (!content) {
        throw new LlmOutputError();
      }

      const parsed = qaSchema.safeParse(parseJson(content));

      if (!parsed.success) {
        throw new LlmOutputError();
      }

      return validateQaSources(parsed.data, input.sources);
    } catch (error) {
      lastError = error;

      if (error instanceof LlmNotConfiguredError) {
        throw error;
      }
    }
  }

  if (
    lastError instanceof LlmOutputError ||
    lastError instanceof SourceInvalidError
  ) {
    throw lastError;
  }

  throw new LlmRequestError();
}
