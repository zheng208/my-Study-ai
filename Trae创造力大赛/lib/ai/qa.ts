import OpenAI from "openai";
import { z } from "zod";

export class QaGenerationError extends Error {
  kind: "timeout" | "format" | "config" | "network";
  constructor(kind: QaGenerationError["kind"] = "network", message = "qa generation failed") {
    super(message);
    this.name = "QaGenerationError";
    this.kind = kind;
  }
}

export type QaSourceInput = {
  id: string;
  label: string;
  title: string | null;
  text: string;
};

export type QaAnswer = {
  answer: string;
  citationIds: string[];
};

const qaResponseSchema = z.object({
  answer: z.string().trim().min(1).max(1500),
  citations: z.array(z.string().trim().min(1)).max(5),
});

const SYSTEM_PROMPT = `你是课程复习助手。请只根据用户提供的课程材料回答问题。

要求：
1. 仅使用给定的来源（来源 ID 标注为 [来源 ID: xxx]）中的内容回答。
2. 回答中涉及的事实必须附带来源 ID，格式为 [sourceId:xxx]。
3. 如果材料无法回答问题，返回：资料不足
4. 不要生成材料中没有的页码、URL 或引用标题。
5. 只返回 JSON，不要 Markdown 代码块。

JSON 结构：
{"answer":"回答正文... [sourceId:S1] [sourceId:S3]","citations":["S1","S3"]}`;

function createClient(): OpenAI {
  const apiKey = process.env.LLM_API_KEY?.trim();
  return new OpenAI({
    apiKey,
    baseURL: process.env.LLM_BASE_URL?.trim() || undefined,
    timeout: 30_000,
    maxRetries: 0,
  });
}

function parseAndValidate(
  content: string,
  validSourceIds: Set<string>,
): QaAnswer | null {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  let json: unknown;
  try {
    json = JSON.parse(cleaned);
  } catch {
    return null;
  }

  const parsed = qaResponseSchema.safeParse(json);
  if (!parsed.success) return null;

  if (parsed.data.answer.includes("资料不足")) {
    return null;
  }

  const citationIds = Array.from(
    new Set(parsed.data.citations.filter((id) => validSourceIds.has(id))),
  );

  return {
    answer: parsed.data.answer,
    citationIds,
  };
}

export async function generateQaAnswer(
  question: string,
  retrievedSources: QaSourceInput[],
): Promise<QaAnswer | null> {
  if (retrievedSources.length === 0) return null;

  const model = process.env.LLM_MODEL?.trim();
  if (!model) throw new QaGenerationError("config", "llm not configured");

  const validSourceIds = new Set(retrievedSources.map((s) => s.id));

  const sourceBlocks = retrievedSources
    .map((s) => {
      const titleLine = s.title ? `标题：${s.title}\n` : "";
      return `[来源 ID: ${s.id}] ${s.label}\n${titleLine}${s.text
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 600)}`;
    })
    .join("\n\n");

  const userPrompt = `用户问题：${question}\n\n相关材料：\n\n${sourceBlocks}`;

  const client = createClient();
  let lastError: unknown;
  let hadTimeout = false;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const completion = await client.chat.completions.create({
        model,
        temperature: 0.3,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) continue;

      const result = parseAndValidate(content, validSourceIds);
      if (result && result.citationIds.length > 0) return result;
    } catch (error: unknown) {
      lastError = error;
      const err = error as { name?: string; code?: string };
      if (err?.name === "TimeoutError" || err?.code === "ETIMEDOUT") {
        hadTimeout = true;
      }
    }
  }

  if (hadTimeout) throw new QaGenerationError("timeout");
  if (lastError) throw new QaGenerationError("network");
  return null;
}
