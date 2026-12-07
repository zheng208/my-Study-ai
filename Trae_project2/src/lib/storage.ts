export type FeedbackEntry = {
  relevance: string;
  weakPointsFound: string;
  willing: string;
  mostHelpful: string;
  changesCount: string;
  changesTime: string;
  note: string;
  time: string;
};

export type SelfReportEntry = {
  text: string;
  time: string;
};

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

export function safeRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage may be unavailable in a restricted preview.
  }
}

export function readList<T>(key: string): T[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function writeList<T>(key: string, list: T[]): boolean {
  return safeSet(key, JSON.stringify(list));
}

export function listRecords(): Array<[string, string]> {
  const records: Array<[string, string]> = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX) && key !== FEEDBACK_KEY && key !== SELF_REPORT_KEY) {
        records.push([key, localStorage.getItem(key) ?? ""]);
      }
    }
  } catch {
    return records;
  }
  return records;
}

export function clearAllLocalData(): number {
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Nothing to clear when storage is unavailable.
  }
  return keys.length;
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
