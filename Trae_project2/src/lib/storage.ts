import { z } from "zod";

export const feedbackEntrySchema = z.object({
  relevance: z.string().max(16),
  weakPointsFound: z.string().max(64),
  willing: z.string().max(64),
  mostHelpful: z.string().max(128),
  changesCount: z.string().max(64),
  changesTime: z.string().max(64),
  note: z.string().max(20000),
  time: z.string().min(1).max(100),
});

export type FeedbackEntry = z.infer<typeof feedbackEntrySchema>;

export const selfReportEntrySchema = z.object({
  text: z.string().trim().min(1).max(20000),
  time: z.string().min(1).max(100),
});

export type SelfReportEntry = z.infer<typeof selfReportEntrySchema>;

export const feedbackListSchema = z.array(feedbackEntrySchema);
export const selfReportListSchema = z.array(selfReportEntrySchema);

export const STORAGE_PREFIX = "defenseloop-";
export const FEEDBACK_KEY = "defenseloop-feedback-list";
export const SELF_REPORT_KEY = "defenseloop-selfreport-list";

export const recordLabels: Record<string, string> = {
  "defenseloop-project-name": "项目名称",
  "defenseloop-project-summary": "项目简介",
  "defenseloop-project-goal": "项目目标",
  "defenseloop-project-work": "实现与验证",
  "defenseloop-contribution": "个人贡献",
  "defenseloop-weakness": "已知薄弱点",
  "defenseloop-answer": "第 1 轮回答",
  "defenseloop-answer-round-2": "第 2 轮回答",
  "defenseloop-followup": "追问补充回答",
  "defenseloop-mobile-followup": "追问补充回答（移动端）",
  "defenseloop-legacy-migration": "旧版本数据快照",
};

export function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSet(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function writeList<T>(key: string, list: T[]): boolean {
  return safeSet(key, JSON.stringify(list));
}

export function formatTime(): string {
  return new Date().toLocaleString("zh-CN", { hour12: false });
}

export function truncate(value: string, max = 60): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export function downloadJson(payload: unknown, filename: string): boolean {
  try {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}
