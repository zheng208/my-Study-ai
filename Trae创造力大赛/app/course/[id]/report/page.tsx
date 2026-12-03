import Link from "next/link";
import { cookies } from "next/headers";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  conceptEvidences,
  concepts,
  courses,
  evidences,
  focusPoints,
  sources,
  tutorSessions,
  tutorTurns,
} from "@/lib/db/schema";
import { SESSION_COOKIE_NAME } from "@/lib/security/session";
import { BottomNav } from "@/components/bottom-nav";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

type ConceptRow = {
  id: string;
  name: string;
  summary: string;
  masteryState: "unlearned" | "fuzzy" | "confused" | "mastered";
  masteryScore: number;
  sources: Array<{
    type: "slide" | "note";
    label: string;
    text: string;
  }>;
  tutorAttempts: number;
  tutorCorrect: number;
};

export default async function ReportPage({ params }: Props) {
  const { id } = await params;
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  const course = sessionId
    ? db
        .select()
        .from(courses)
        .where(and(eq(courses.id, id), eq(courses.sessionId, sessionId)))
        .get()
    : undefined;

  if (!course) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col gap-4 px-4 py-10">
        <Link className="text-sm text-ink-secondary" href="/">
          ‹ 返回首页
        </Link>
        <h1 className="text-[30px] leading-[38px] font-semibold">课程不存在</h1>
        <Link
          className="flex h-12 items-center justify-center rounded bg-accent text-base font-medium text-white"
          href="/create"
        >
          创建新课程
        </Link>
      </main>
    );
  }

  const conceptRows = db
    .select()
    .from(concepts)
    .where(eq(concepts.courseId, id))
    .all();

  const sourceJoin = db
    .select({
      conceptId: conceptEvidences.conceptId,
      sourceType: sources.type,
      pageNumber: sources.pageNumber,
      paragraphIndex: sources.paragraphIndex,
      text: sources.text,
    })
    .from(conceptEvidences)
    .innerJoin(evidences, eq(conceptEvidences.evidenceId, evidences.id))
    .innerJoin(sources, eq(evidences.sourceId, sources.id))
    .where(eq(evidences.courseId, id))
    .all();

  const sourceMap = new Map<string, Array<{ type: "slide" | "note"; label: string; text: string }>>();
  for (const row of sourceJoin) {
    const list = sourceMap.get(row.conceptId) ?? [];
    list.push({
      type: row.sourceType,
      label:
        row.sourceType === "slide"
          ? `PPT ${row.pageNumber}`
          : `笔记 ${(row.paragraphIndex ?? 0) + 1}`,
      text: row.text,
    });
    sourceMap.set(row.conceptId, list);
  }

  const tutorSessRows = db
    .select()
    .from(tutorSessions)
    .where(eq(tutorSessions.courseId, id))
    .all();

  const tutorAttemptCounts = new Map<string, { attempts: number; correct: number }>();
  for (const ts of tutorSessRows) {
    let correct = 0;
    const turns = db
      .select()
      .from(tutorTurns)
      .where(eq(tutorTurns.sessionId, ts.id))
      .all();
    for (const t of turns) {
      if (t.role === "tutor" && t.diagnosisJson) {
        try {
          const diag = JSON.parse(t.diagnosisJson) as { verdict?: string };
          if (diag.verdict === "correct") correct++;
        } catch {
          // ignore
        }
      }
    }
    tutorAttemptCounts.set(ts.conceptId, {
      attempts: ts.attempt,
      correct,
    });
  }

  const conceptsWithStats: ConceptRow[] = conceptRows.map((c) => {
    const tutor = tutorAttemptCounts.get(c.id) ?? { attempts: 0, correct: 0 };
    return {
      id: c.id,
      name: c.name,
      summary: c.summary,
      masteryState: c.masteryState,
      masteryScore: c.masteryScore,
      sources: sourceMap.get(c.id) ?? [],
      tutorAttempts: tutor.attempts,
      tutorCorrect: tutor.correct,
    };
  });

  const sorted = [...conceptsWithStats].sort((a, b) => {
    if (a.masteryScore !== b.masteryScore) return a.masteryScore - b.masteryScore;
    return b.tutorAttempts - a.tutorAttempts;
  });

  const weakest = sorted.filter((c) => c.masteryScore < 60);
  const strongest = [...conceptsWithStats].sort((a, b) => b.masteryScore - a.masteryScore)[0];

  const avgScore =
    conceptsWithStats.length > 0
      ? Math.round(
          conceptsWithStats.reduce((sum, c) => sum + c.masteryScore, 0) /
            conceptsWithStats.length,
        )
      : 0;

  const focusRows = db
    .select()
    .from(focusPoints)
    .where(eq(focusPoints.courseId, id))
    .orderBy(desc(focusPoints.score))
    .all();

  const totalAttempts = tutorSessRows.reduce((sum, s) => sum + s.attempt, 0);

  const weaknessText =
    weakest.length === 0
      ? "概念间掌握比较均衡。"
      : weakest.length === 1
        ? `能解释问题大概方向，但容易忽略「${weakest[0].name}」的关键细节。`
        : `能解释部分概念，但「${weakest[0].name}」和「${weakest[1].name}」都存在明显薄弱点。`;

  const actions: string[] = [];
  if (weakest[0]) {
    actions.push(`重新练习「${weakest[0].name}」，集中解决诊断中标出的误解。`);
    const srcLabels = weakest[0].sources.slice(0, 2).map((s) => s.label).join("、");
    if (srcLabels) {
      actions.push(`重点复习来源：${srcLabels}。`);
    }
  }
  const nextUp = sorted.find((c) => c.id !== weakest[0]?.id && c.masteryScore < 80);
  if (nextUp) {
    actions.push(`接着练习「${nextUp.name}」，在教练中验证你的理解。`);
  } else if (strongest) {
    actions.push(`巩固「${strongest.name}」，尝试自己举一个反例。`);
  }
  while (actions.length < 3) {
    actions.push(`花 5 分钟在笔记中快速过一遍所有概念的摘要。`);
  }
  const finalActions = actions.slice(0, 3);

  return (
    <main className="mx-auto min-h-dvh w-full max-w-[430px] pb-20">
      <header className="sticky top-0 z-20 border-b border-line bg-surface px-4 py-3">
        <div className="flex items-center justify-between">
          <Link className="text-sm text-ink-secondary" href={`/course/${id}`}>
            ‹ 地图
          </Link>
          <p className="font-mono text-xs text-ink-secondary truncate max-w-[200px]">
            {course.name}
          </p>
          <Link className="text-sm text-ink-secondary" href="/">
            首页
          </Link>
        </div>
      </header>

      <div className="px-4 pt-4 space-y-4">
        <section className="rounded-lg border border-line bg-surface p-4">
          <p className="font-mono text-xs text-ink-secondary">掌握概览</p>
          <div className="mt-2 flex items-end gap-3">
            <span className="text-[30px] leading-[38px] font-semibold">
              {avgScore}
            </span>
            <span className="text-sm text-ink-secondary pb-1">
              / 100 · 平均掌握分数
            </span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
            {(["mastered", "fuzzy", "confused", "unlearned"] as const).map(
              (state) => {
                const count = conceptsWithStats.filter(
                  (c) => c.masteryState === state,
                ).length;
                const labelMap = {
                  mastered: "已掌握",
                  fuzzy: "模糊",
                  confused: "易混",
                  unlearned: "未学",
                };
                return (
                  <div
                    key={state}
                    className="rounded border border-line bg-surface-subtle p-2"
                  >
                    <p className="font-mono text-base font-semibold">{count}</p>
                    <p className="text-ink-secondary">{labelMap[state]}</p>
                  </div>
                );
              },
            )}
          </div>
        </section>

        <section>
          <h2 className="text-[18px] leading-[28px] font-semibold mb-2">
            薄弱发现
          </h2>
          <div className="rounded-lg border border-line bg-surface p-3 space-y-2">
            <p className="text-sm leading-[22px] text-ink">{weaknessText}</p>
            <div className="text-xs text-ink-secondary">
              教练练习 {tutorSessRows.length} 次 · 共 {totalAttempts} 次尝试
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-[18px] leading-[28px] font-semibold mb-2">
            下一步动作
          </h2>
          <ol className="space-y-2">
            {finalActions.map((action, i) => (
              <li
                key={i}
                className="rounded-lg border border-line bg-surface p-3 flex items-start gap-3"
              >
                <span className="font-mono text-sm text-accent shrink-0">
                  {i + 1}.
                </span>
                <p className="text-sm leading-[22px]">{action}</p>
              </li>
            ))}
          </ol>
        </section>

        {focusRows.length > 0 && (
          <section>
            <h2 className="text-[18px] leading-[28px] font-semibold mb-2">
              重点回顾
            </h2>
            <ul className="space-y-2">
              {focusRows.map((fp) => {
                const concept = conceptRows.find((c) => c.id === fp.conceptId);
                return (
                  <li
                    key={fp.id}
                    className="rounded-lg border border-line bg-surface p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {concept?.name ?? "概念"}
                      </span>
                      <span className="font-mono text-xs text-accent">
                        {fp.score}
                      </span>
                    </div>
                    <div className="mt-1 flex gap-2 text-xs text-ink-secondary">
                      {(JSON.parse(fp.reasonsJson) as string[]).map(
                        (r: string, i: number) => (
                          <span key={i}>{r}</span>
                        ),
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {sorted.length > 0 && (
          <section>
            <h2 className="text-[18px] leading-[28px] font-semibold mb-2">
              概念掌握
            </h2>
            <ul className="space-y-2">
              {sorted.map((c) => (
                <li
                  key={c.id}
                  className="rounded-lg border border-line bg-surface p-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{c.name}</span>
                    <span className="font-mono text-sm">{c.masteryScore}</span>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-surface-subtle overflow-hidden">
                    <div
                      className="h-full bg-accent transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, c.masteryScore))}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-ink-secondary">
                    {c.masteryState}
                    {c.tutorAttempts > 0 && ` · 练习 ${c.tutorAttempts} 次`}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="rounded-lg border border-line bg-surface p-4 space-y-3">
          <Link
            href={`/course/${id}`}
            className="flex h-12 w-full items-center justify-center rounded bg-accent text-base font-medium text-white"
          >
            回到知识地图
          </Link>
          <Link
            href={`/course/${id}/tutor`}
            className="flex h-12 w-full items-center justify-center rounded border border-line text-base font-medium"
          >
            继续练习
          </Link>
        </section>
      </div>

      <BottomNav courseId={id} />
    </main>
  );
}
