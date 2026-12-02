"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { StatusBar, TopBar } from "@/components/chrome";
import { Icon } from "@/components/icons";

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

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function CreateCourseForm() {
  const router = useRouter();
  const [courseName, setCourseName] = useState("");
  const [school, setSchool] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileConfirmed, setFileConfirmed] = useState(false);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void fetch("/api/session", { method: "POST" }).catch(() => undefined);
  }, []);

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

    if (!fileConfirmed) {
      return "请确认课件为文字型且不超过 30 页";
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
            setProgress(
              processEvent.stage === "parse"
                ? `正在解析课件… ${processEvent.percent}%`
                : `正在生成概念… ${processEvent.percent}%`,
            );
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

  const notesRemaining = Math.max(0, MIN_NOTES_LENGTH - notes.trim().length);
  const actionHint = progress
    ? progress
    : notesRemaining > 0
      ? `笔记还需 ${notesRemaining} 个字符`
      : !rightsConfirmed
        ? "请确认材料使用权"
        : "文件与笔记只用于本次课程";

  return (
    <form className="screen" noValidate onSubmit={handleSubmit}>
      <StatusBar />
      <TopBar
        backHref="/"
        right={
          <Link aria-label="关闭" className="icon-btn" href="/">
            <Icon name="close" />
          </Link>
        }
        title="创建课程"
      />

      <main className="page s02-page">
        <ol aria-label="创建进度" className="stepper__list">
          <li className={`step${courseName.trim() ? " is-done" : ""}`}>
            <span className="step__num">01</span>
            <span className="step__label">课程信息</span>
          </li>
          <li className="step is-current">
            <span className="step__num">02</span>
            <span className="step__label">上传课件</span>
          </li>
          <li className="step">
            <span className="step__num">03</span>
            <span className="step__label">生成地图</span>
          </li>
        </ol>

        <section aria-label="课程信息" className="course-summary">
          <p className="section-kicker">课程信息</p>
          <div className="field">
            <label className="field__label" htmlFor="course-name">
              课程名称
            </label>
            <input
              className="field__input"
              id="course-name"
              maxLength={50}
              onChange={(event) => setCourseName(event.target.value)}
              placeholder="例如：数据结构与算法"
              required
              value={courseName}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="course-school">
              学校（选填）
            </label>
            <input
              className="field__input"
              id="course-school"
              maxLength={80}
              onChange={(event) => setSchool(event.target.value)}
              placeholder="例如：示例大学"
              value={school}
            />
          </div>
        </section>

        <section aria-label="上传课件" className="form-block">
          <div className="form-block__head">
            <h2 className="form-block__title">上传课件</h2>
            <span className="required-tag required-tag--accent">必填</span>
          </div>
          <p className="form-block__meta">
            一份文字型 PPTX/PDF，最多 30 页、50 MB。
          </p>

          <div className={`file-card${file ? "" : " is-empty"}`}>
            <span className="file-badge">
              {file?.name.toLowerCase().endsWith(".pdf") ? "PDF" : "PPT"}
            </span>
            <div className="file-card__body">
              <p className="file-card__name">
                {file ? file.name : "尚未选择文件"}
              </p>
              <p className="file-card__meta">
                {file
                  ? `${formatBytes(file.size)} · 文字型课件`
                  : "支持 PPTX / PDF"}
              </p>
            </div>
            <span
              className={`status-tag ${file ? "status-tag--success" : "status-tag--accent"}`}
            >
              {file ? "已选择" : "待上传"}
            </span>
          </div>

          <input
            accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            className="file-input-native"
            id="course-file"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setFileConfirmed(false);
            }}
            required
            type="file"
          />
          <label className="btn btn--secondary btn--compact btn--block" htmlFor="course-file">
            {file ? "重新选择文件" : "选择文件"}
          </label>

          {file ? (
            <>
              <p className="form-hint">
                <Icon name="info" size={14} />
                当前文件不会长期保存，解析完成后立即删除。
              </p>
              <label className="check-row" htmlFor="file-confirmed">
                <input
                  checked={fileConfirmed}
                  id="file-confirmed"
                  onChange={(event) => setFileConfirmed(event.target.checked)}
                  type="checkbox"
                />
                <span className="check-row__box">
                  <Icon name="check" size={12} />
                </span>
                <span className="check-row__text">
                  我确认课件为文字型，且不超过
                  <span className="data"> 30 </span>
                  页。
                </span>
              </label>
            </>
          ) : (
            <p className="form-hint form-hint--warning">
              <Icon name="info" size={14} />
              请上传文字型课件。扫描版 PDF 请先转换为文字版。
            </p>
          )}
        </section>

        <section aria-label="粘贴笔记" className="form-block">
          <div className="form-block__head">
            <h2 className="form-block__title">粘贴笔记</h2>
            <span className="required-tag required-tag--accent">必填</span>
          </div>
          <p className="form-block__meta">
            本次课程的课堂笔记、例题或疑问，至少 50 个字符。
          </p>
          <label className="sr-only" htmlFor="course-notes">
            课程笔记
          </label>
          <textarea
            className="textarea"
            id="course-notes"
            maxLength={MAX_NOTES_LENGTH}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="粘贴你的课程笔记…"
            required
            value={notes}
          />
          <div className="field-foot">
            <span className="char-count">
              <span className="data" data-note-current>
                {notes.length}
              </span>{" "}
              / <span className="data">50,000</span>
            </span>
          </div>
        </section>

        <section aria-label="材料授权" className="auth-block">
          <label className="check-row" htmlFor="rights-confirmed">
            <input
              checked={rightsConfirmed}
              id="rights-confirmed"
              onChange={(event) => setRightsConfirmed(event.target.checked)}
              type="checkbox"
            />
            <span className="check-row__box">
              <Icon name="check" size={12} />
            </span>
            <span className="check-row__text">
              <span className="required-tag">必填</span>
              我确认拥有该课程材料的使用权，且材料不含敏感个人信息。
            </span>
          </label>
          <p className="privacy-note">
            <Icon name="lock" size={14} />
            课件与笔记仅在本次匿名课程中使用，默认保留 7 天，可随时清空。
          </p>
        </section>

        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}
      </main>

      <div className="actionbar">
        <p aria-live="polite" className="actionbar__hint">
          {actionHint}
        </p>
        <button
          className="btn btn--primary btn--block"
          disabled={submitting}
          type="submit"
        >
          {submitting ? "正在创建…" : "开始生成知识地图"}
          {submitting ? null : (
            <Icon className="btn__arrow" name="arrow" size={18} />
          )}
        </button>
      </div>
    </form>
  );
}
