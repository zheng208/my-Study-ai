import OpenAI from "openai";
import { z } from "zod";
import {
  LlmNotConfiguredError,
  LlmOutputError,
  LlmRequestError,
  SourceInvalidError,
} from "./concepts";
import type {
  DiagnosisGeneration,
  MaterialSource,
  QuestionGeneration,
} from "@/lib/tutor/types";

const MAX_SOURCE_TEXT = 1000;
const MAX_PROMPT_CHARS = 16_000;

const questionSchema = z.object({
  question: z.string().trim().min(1).max(300),
  expectedPoints: z.array(z.string().trim().min(1).max(120)).min(1).max(5),
  hints: z.array(z.string().trim().min(1).max(300)).min(1).max(3),
  explanation: z.string().trim().min(1).max(800),
  sourceIds: z.array(z.string().trim().min(1)).min(1).max(5),
});

const diagnosisSchema = z.object({
  result: z.enum(["correct", "partial", "incorrect"]),
  covered: z.array(z.string().trim().min(1).max(160)).max(5),
  missing: z.array(z.string().trim().min(1).max(160)).max(5),
  misconceptions: z.array(z.string().trim().min(1).max(160)).max(3),
  hint: z.string().trim().min(1).max(400),
  explanation: z.string().trim().min(1).max(1000),
  sourceIds: z.array(z.string().trim().min(1)).min(1).max(5),
});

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

function buildMaterialBlock(sources: MaterialSource[]): string {
  const blocks: string[] = [];
  let totalLength = 0;

  for (const source of sources) {
    const text = source.text.replace(/\s+/g, " ").trim().slice(0, MAX_SOURCE_TEXT);
    const block = `[来源 ID: ${source.id}] ${source.label}\n${text}`;

    if (totalLength + block.length > MAX_PROMPT_CHARS) {
      break;
    }

    blocks.push(block);
    totalLength += block.length;
  }

  return blocks.join("\n\n");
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

function validateSourceIds(
  sourceIds: string[],
  sources: MaterialSource[],
): string[] {
  const validIds = new Set(sources.map((source) => source.id));
  const unique = Array.from(
    new Set(sourceIds.map((sourceId) => sourceId.trim()).filter(Boolean)),
  ).filter((sourceId) => validIds.has(sourceId));

  if (unique.length === 0) {
    throw new SourceInvalidError();
  }

  return unique;
}

async function generateJson<T>(input: {
  system: string;
  user: string;
  schema: z.ZodType<T>;
}): Promise<T> {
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
        temperature: 0.2,
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.user },
        ],
      });

      const content = completion.choices[0]?.message?.content;

      if (!content) {
        throw new LlmOutputError();
      }

      const parsed = input.schema.safeParse(parseJson(content));

      if (!parsed.success) {
        throw new LlmOutputError();
      }

      return parsed.data;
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

const QUESTION_SYSTEM_PROMPT = `你是苏格拉底式学习教练。请只根据用户提供的课程材料，围绕一个概念提出一个能检验理解的问题。

要求：
1. 问题要具体、可回答，不要问“你懂了吗”这类空泛问题。
2. 给出 2—4 个参考答案要点、1—3 条递进提示，以及一段完整解释。
3. 解释和提示都必须基于材料，不得引入材料之外的新事实。
4. sourceIds 必须来自材料中标注的“来源 ID”，至少一个。
5. 不要生成材料中没有的页码、URL 或引用标题。
6. 只返回 JSON，不要 Markdown 代码块。

JSON 结构：
{"question":"问题","expectedPoints":["要点 1","要点 2"],"hints":["提示 1","提示 2"],"explanation":"完整解释","sourceIds":["来源 ID"]}`;

export async function generateTutorQuestion(input: {
  conceptName: string;
  conceptSummary: string;
  sources: MaterialSource[];
}): Promise<QuestionGeneration> {
  if (input.sources.length === 0) {
    throw new SourceInvalidError();
  }

  const raw = await generateJson({
    system: QUESTION_SYSTEM_PROMPT,
    user: `概念：${input.conceptName}
概念摘要：${input.conceptSummary}

课程材料：
${buildMaterialBlock(input.sources)}`,
    schema: questionSchema,
  });

  return {
    ...raw,
    sourceIds: validateSourceIds(raw.sourceIds, input.sources),
  };
}

const DIAGNOSIS_SYSTEM_PROMPT = `你是苏格拉底式学习教练。请根据课程材料、原始问题和参考答案，诊断学生的回答。

要求：
1. result 只能是 correct、partial 或 incorrect。
2. covered 写出学生已经说对的部分；missing 写出关键遗漏；misconceptions 写出明确错误或混淆，没有就返回空数组。
3. hint 是下一步思考方向，不能直接给出完整答案；第一次回答时尤其如此。
4. explanation 是完整解释，只能在系统允许揭示时展示。
5. 所有判断必须基于材料，不得引入材料之外的新事实。
6. sourceIds 必须来自材料中标注的“来源 ID”，至少一个。
7. 只返回 JSON，不要 Markdown 代码块。

JSON 结构：
{"result":"partial","covered":["已覆盖的点"],"missing":["遗漏的点"],"misconceptions":["误区"],"hint":"下一步提示","explanation":"完整解释","sourceIds":["来源 ID"]}`;

export async function diagnoseTutorAnswer(input: {
  conceptName: string;
  question: string;
  expectedPoints: string[];
  referenceExplanation: string;
  hints: string[];
  sources: MaterialSource[];
  answer: string;
  attempt: number;
}): Promise<DiagnosisGeneration> {
  if (input.sources.length === 0) {
    throw new SourceInvalidError();
  }

  const raw = await generateJson({
    system: DIAGNOSIS_SYSTEM_PROMPT,
    user: `概念：${input.conceptName}
问题：${input.question}
参考答案要点：${input.expectedPoints.join("；")}
参考解释：${input.referenceExplanation}
可用提示：${input.hints.join("；")}
学生第 ${input.attempt} 次回答：${input.answer}

课程材料：
${buildMaterialBlock(input.sources)}`,
    schema: diagnosisSchema,
  });

  return {
    ...raw,
    sourceIds: validateSourceIds(raw.sourceIds, input.sources),
  };
}
