import OpenAI from "openai";
import { z } from "zod";

export class LlmNotConfiguredError extends Error {
  constructor() {
    super("llm not configured");
    this.name = "LlmNotConfiguredError";
  }
}

export class LlmOutputError extends Error {
  constructor() {
    super("llm output invalid");
    this.name = "LlmOutputError";
  }
}

export class SourceInvalidError extends Error {
  constructor() {
    super("source invalid");
    this.name = "SourceInvalidError";
  }
}

export class LlmRequestError extends Error {
  constructor() {
    super("llm request failed");
    this.name = "LlmRequestError";
  }
}

export type ConceptSourceInput = {
  id: string;
  label: string;
  title: string | null;
  text: string;
};

export type ExtractedConcept = {
  name: string;
  summary: string;
  sourceIds: string[];
  confidence: number;
};

const MAX_SOURCE_TEXT = 1200;
const MAX_PROMPT_CHARS = 30_000;

const conceptResponseSchema = z.object({
  concepts: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        summary: z.string().trim().min(1).max(500),
        sourceRefs: z
          .array(
            z.object({
              sourceId: z.string().trim().min(1),
            }),
          )
          .min(1),
        confidence: z.number().min(0).max(1).optional(),
      }),
    )
    .min(1)
    .max(8),
});

const SYSTEM_PROMPT = `你是课程复习助手。请只根据用户提供的课程材料抽取知识点。

要求：
1. 输出 5—8 个概念；材料不足时可以少于 5 个。
2. 每个概念必须有 1—3 个来源，sourceId 必须来自材料中标注的“来源 ID”。
3. 不要生成材料中没有的页码、URL 或引用标题。
4. 概念名称不超过 20 字，摘要不超过 120 字。
5. 只返回 JSON，不要 Markdown 代码块。

JSON 结构：
{"concepts":[{"name":"概念名称","summary":"一句话摘要","sourceRefs":[{"sourceId":"来源 ID"}],"confidence":0.9}]}`;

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

function buildUserPrompt(sources: ConceptSourceInput[]): string {
  const blocks: string[] = [];
  let totalLength = 0;

  for (const source of sources) {
    const text = source.text.replace(/\s+/g, " ").trim().slice(0, MAX_SOURCE_TEXT);
    const titleLine = source.title ? `\n标题：${source.title}` : "";
    const block = `[来源 ID: ${source.id}] ${source.label}${titleLine}\n${text}`;

    if (totalLength + block.length > MAX_PROMPT_CHARS) {
      break;
    }

    blocks.push(block);
    totalLength += block.length;
  }

  return `课程材料如下：\n\n${blocks.join("\n\n")}`;
}

function parseAndValidate(
  content: string,
  sources: ConceptSourceInput[],
): ExtractedConcept[] {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  let json: unknown;

  try {
    json = JSON.parse(cleaned);
  } catch {
    throw new LlmOutputError();
  }

  const parsed = conceptResponseSchema.safeParse(json);

  if (!parsed.success) {
    throw new LlmOutputError();
  }

  const validSourceIds = new Set(sources.map((source) => source.id));

  const concepts = parsed.data.concepts.map((concept) => {
    const sourceIds = Array.from(
      new Set(
        concept.sourceRefs
          .map((ref) => ref.sourceId.trim())
          .filter((sourceId) => validSourceIds.has(sourceId)),
      ),
    );

    if (sourceIds.length === 0) {
      throw new SourceInvalidError();
    }

    return {
      name: concept.name,
      summary: concept.summary,
      sourceIds: sourceIds.slice(0, 3),
      confidence: concept.confidence ?? 0.8,
    };
  });

  if (concepts.length === 0) {
    throw new LlmOutputError();
  }

  return concepts.slice(0, 8);
}

export async function generateConcepts(
  sources: ConceptSourceInput[],
): Promise<ExtractedConcept[]> {
  if (sources.length === 0) {
    throw new LlmOutputError();
  }

  const model = process.env.LLM_MODEL?.trim();
  if (!model) {
    throw new LlmNotConfiguredError();
  }

  const client = createClient();
  const userPrompt = buildUserPrompt(sources);
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const completion = await client.chat.completions.create({
        model,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      });

      const content = completion.choices[0]?.message?.content;

      if (!content) {
        throw new LlmOutputError();
      }

      return parseAndValidate(content, sources);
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
