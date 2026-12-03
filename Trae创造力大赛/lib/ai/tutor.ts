import OpenAI from "openai";
import { z } from "zod";

export class TutorGenerationError extends Error {
  kind: "timeout" | "format" | "config" | "network";
  constructor(kind: TutorGenerationError["kind"] = "network", message = "tutor generation failed") {
    super(message);
    this.name = "TutorGenerationError";
    this.kind = kind;
  }
}

export type TutorSourceInput = {
  id: string;
  label: string;
  title: string | null;
  text: string;
};

export type TutorQuestion = {
  question: string;
  citations: string[];
};

export type TutorDiagnosis = {
  verdict: "correct" | "partial" | "wrong";
  explanation: string;
  citations: string[];
};

export type TutorHint = {
  hint: string;
  citations: string[];
};

export type TutorReveal = {
  answer: string;
  explanation: string;
  citations: string[];
};

function createClient(): OpenAI {
  const apiKey = process.env.LLM_API_KEY?.trim();
  return new OpenAI({
    apiKey,
    baseURL: process.env.LLM_BASE_URL?.trim() || undefined,
    timeout: 30_000,
    maxRetries: 0,
  });
}

function sourceBlock(sources: TutorSourceInput[]): string {
  return sources
    .map((s) => {
      const titleLine = s.title ? `标题：${s.title}\n` : "";
      return `[来源 ID: ${s.id}] ${s.label}\n${titleLine}${s.text
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 500)}`;
    })
    .join("\n\n");
}

async function callLlm(
  systemPrompt: string,
  userPrompt: string,
  validSourceIds: Set<string>,
  schema: z.ZodTypeAny,
): Promise<unknown | null> {
  const model = process.env.LLM_MODEL?.trim();
  if (!model) throw new TutorGenerationError("config", "llm not configured");

  const client = createClient();
  let hadTimeout = false;
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const completion = await client.chat.completions.create({
        model,
        temperature: 0.4,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) continue;

      const cleaned = content
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");

      const json = JSON.parse(cleaned);
      const parsed = schema.safeParse(json);
      if (!parsed.success) continue;

      const filtered = filterCitations(parsed.data, validSourceIds);
      return filtered;
    } catch (error: unknown) {
      lastError = error;
      const err = error as { name?: string; code?: string };
      if (err?.name === "TimeoutError" || err?.code === "ETIMEDOUT") {
        hadTimeout = true;
      }
    }
  }

  if (hadTimeout) throw new TutorGenerationError("timeout");
  if (lastError) throw new TutorGenerationError("network");
  return null;
}

function filterCitations(obj: unknown, validIds: Set<string>): unknown {
  if (Array.isArray(obj)) return obj.map((o) => filterCitations(o, validIds));
  if (obj && typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (k === "citations" && Array.isArray(v)) {
        out[k] = v.filter((id) => typeof id === "string" && validIds.has(id));
      } else {
        out[k] = filterCitations(v, validIds);
      }
    }
    return out;
  }
  return obj;
}

export async function generateQuestion(
  conceptName: string,
  conceptSummary: string,
  sources: TutorSourceInput[],
): Promise<TutorQuestion | null> {
  if (sources.length === 0) return null;
  const validIds = new Set(sources.map((s) => s.id));

  const schema = z.object({
    question: z.string().trim().min(1).max(300),
    citations: z.array(z.string().trim().min(1)).min(1).max(3),
  });

  const systemPrompt = `你是课程学习教练。针对给定的概念出一道理解性问题。
要求：问题不能是事实回忆，要考察学生是否真的理解。只返回 JSON。
{"question":"...","citations":["来源ID1","来源ID2"]}`;

  const userPrompt = `概念：${conceptName}
摘要：${conceptSummary}
来源材料：
${sourceBlock(sources)}`;

  const result = await callLlm(systemPrompt, userPrompt, validIds, schema);
  if (!result) return null;
  return result as TutorQuestion;
}

export async function diagnoseAnswer(
  question: string,
  studentAnswer: string,
  sources: TutorSourceInput[],
): Promise<TutorDiagnosis | null> {
  if (sources.length === 0) return null;
  const validIds = new Set(sources.map((s) => s.id));

  const schema = z.object({
    verdict: z.enum(["correct", "partial", "wrong"]),
    explanation: z.string().trim().min(1).max(500),
    citations: z.array(z.string().trim().min(1)).max(3),
  });

  const systemPrompt = `你是课程学习教练。根据来源材料判断学生回答。
verdict: correct(完全正确), partial(部分正确), wrong(关键错误)。
只返回 JSON: {"verdict":"...","explanation":"...","citations":["..."]}`;

  const userPrompt = `问题：${question}
学生回答：${studentAnswer}
来源材料：
${sourceBlock(sources)}`;

  const result = await callLlm(systemPrompt, userPrompt, validIds, schema);
  if (!result) return null;
  return result as TutorDiagnosis;
}

export async function generateHint(
  question: string,
  diagnosis: TutorDiagnosis,
  sources: TutorSourceInput[],
): Promise<TutorHint | null> {
  if (sources.length === 0) return null;
  const validIds = new Set(sources.map((s) => s.id));

  const schema = z.object({
    hint: z.string().trim().min(1).max(300),
    citations: z.array(z.string().trim().min(1)).max(3),
  });

  const systemPrompt = `你是课程学习教练。给出一个提示，帮助学生自己找到正确答案。
不要直接给出答案。只返回 JSON: {"hint":"...","citations":["..."]}`;

  const userPrompt = `问题：${question}
诊断：${diagnosis.explanation}
来源材料：
${sourceBlock(sources)}`;

  const result = await callLlm(systemPrompt, userPrompt, validIds, schema);
  if (!result) return null;
  return result as TutorHint;
}

export async function generateReveal(
  question: string,
  sources: TutorSourceInput[],
): Promise<TutorReveal | null> {
  if (sources.length === 0) return null;
  const validIds = new Set(sources.map((s) => s.id));

  const schema = z.object({
    answer: z.string().trim().min(1).max(300),
    explanation: z.string().trim().min(1).max(600),
    citations: z.array(z.string().trim().min(1)).min(1).max(3),
  });

  const systemPrompt = `你是课程学习教练。给出问题的完整标准答案和解释。
只返回 JSON: {"answer":"...","explanation":"...","citations":["..."]}`;

  const userPrompt = `问题：${question}
来源材料：
${sourceBlock(sources)}`;

  const result = await callLlm(systemPrompt, userPrompt, validIds, schema);
  if (!result) return null;
  return result as TutorReveal;
}
