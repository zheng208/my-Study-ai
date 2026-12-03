"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const MAX_FILE_SIZE = 50 * 1024 * 1024;
const MIN_NOTES_LENGTH = 50;
const MAX_NOTES_LENGTH = 50_000;

type ProcessEvent =
  | { type: "progress"; stage: string; percent: number }
  | { type: "complete"; courseId: string }
  | { type: "error"; code?: string; message: string };

function parseEvent(line: string): ProcessEvent | null {
  try {
    return JSON.parse(line) as ProcessEvent;
  } catch {
    return null;
  }
}

export function CreateCourseForm() {
  const router = useRouter();
  const [courseName, setCourseName] = useState("");
  const [school, setSchool] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void fetch("/api/session", { method: "POST" }).catch(() => undefined);
  }, []);

  const isFormValid = useMemo(() => {
    if (courseName.trim().length < 1 || courseName.trim().length > 50) return false;
    if (school.trim().length > 80) return false;
    if (!file) return false;
    if (!/\.(pdf|pptx)$/i.test(file.name)) return false;
    if (file.size === 0 || file.size > MAX_FILE_SIZE) return false;
    if (notes.trim().length < MIN_NOTES_LENGTH || notes.length > MAX_NOTES_LENGTH) return false;
    if (!rightsConfirmed) return false;
    return true;
  }, [courseName, school, file, notes, rightsConfirmed]);

  function validate(): string | null {
    if (courseName.trim().length < 1 || courseName.trim().length > 50) {
      return "课程名称需为 1—50 个字符";
    }

    if (school.trim().length > 80) {
      return "学校名称不能超过 80 个字符";
    }

    if (!file) {
      return "请上传一份 PPTX 或 PDF 文件";
    }

    if (!/\.(pdf|pptx)$/i.test(file.name)) {
      return "仅支持 PDF 或 PPTX 文件";
    }

    if (file.size === 0) {
      return "文件为空，请重新选择";
    }

    if (file.size > MAX_FILE_SIZE) {
      return "文件超过 50 MB";
    }

    if (notes.trim().length < MIN_NOTES_LENGTH) {
      return "请至少粘贴 50 个字符的笔记";
    }

    if (notes.length > MAX_NOTES_LENGTH) {
      return "笔记不能超过 50,000 个字符";
    }

    if (!rightsConfirmed) {
      return "请确认你拥有课程材料的使用权";
    }

    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    const validationMessage = validate();
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    if (!file) {
      return;
    }

    setError(null);
    setProgress("正在校验文件…");
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.set("file", file);
      formData.set("notes", notes);
      formData.set("courseName", courseName.trim());
      formData.set("school", school.trim());
      formData.set("rightsConfirmed", rightsConfirmed ? "true" : "false");

      const response = await fetch("/api/courses/process", {
        method: "POST",
        body: formData,
      });

      if (!response.body) {
        throw new Error("empty response");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let completed = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) {
            continue;
          }

          const processEvent = parseEvent(line);
          if (!processEvent) {
            continue;
          }

          if (processEvent.type === "progress") {
            setProgress(`正在创建课程… ${processEvent.percent}%`);
          }

          if (processEvent.type === "error") {
            setError(processEvent.message);
            setProgress(null);
            return;
          }

          if (processEvent.type === "complete") {
            completed = true;
            router.push(`/course/${processEvent.courseId}`);
          }
        }
      }

      if (!completed) {
        setError("课程创建未完成，请重试");
        setProgress(null);
      }
    } catch {
      setError("请求失败，请检查网络后重试");
      setProgress(null);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium" htmlFor="course-name">
          课程名称
        </label>
        <input
          className="h-12 w-full rounded border border-line bg-surface px-3 text-base outline-none focus:border-accent"
          id="course-name"
          maxLength={50}
          onChange={(event) => setCourseName(event.target.value)}
          required
          value={courseName}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium" htmlFor="course-school">
          学校（选填）
        </label>
        <input
          className="h-12 w-full rounded border border-line bg-surface px-3 text-base outline-none focus:border-accent"
          id="course-school"
          maxLength={80}
          onChange={(event) => setSchool(event.target.value)}
          value={school}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium" htmlFor="course-file">
          课件
        </label>
        <input
          accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          className="min-h-12 w-full rounded border border-line bg-surface px-3 py-2 text-base file:mr-3 file:rounded file:border-0 file:bg-surface-subtle file:px-3 file:py-2 file:text-sm"
          id="course-file"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          required
          type="file"
        />
        <p className="text-xs text-ink-tertiary">
          仅支持文字型 PPTX/PDF，最多 30 页、50 MB。
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium" htmlFor="course-notes">
          课程笔记
        </label>
        <textarea
          className="min-h-40 w-full rounded border border-line bg-surface p-3 text-base outline-none focus:border-accent"
          id="course-notes"
          maxLength={50_000}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="粘贴你的课程笔记，至少 50 个字符。"
          required
          value={notes}
        />
        <p className="font-mono text-xs text-ink-tertiary">
          {notes.length} / 50,000
        </p>
      </div>

      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input
          checked={rightsConfirmed}
          className="mt-1 h-5 w-5"
          onChange={(event) => setRightsConfirmed(event.target.checked)}
          type="checkbox"
        />
        <span>我确认拥有该课程材料的使用权，且材料不含敏感个人信息。</span>
      </label>

      {error ? (
        <p
          className="rounded border border-danger bg-danger-soft p-3 text-sm text-danger"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {progress ? (
        <p aria-live="polite" className="text-sm text-ink-secondary">
          {progress}
        </p>
      ) : null}

      <button
        className="h-12 rounded bg-accent text-base font-medium text-white disabled:opacity-60 disabled:cursor-not-allowed"
        disabled={submitting || !isFormValid}
        type="submit"
      >
        {submitting ? "正在创建…" : "开始生成知识地图"}
      </button>
    </form>
  );
}
