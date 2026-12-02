import Link from "next/link";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { KnowledgeScreen } from "@/components/knowledge-screen";
import { StatusBar, TopBar } from "@/components/chrome";
import { db } from "@/lib/db";
import {
  conceptEvidences,
  concepts as conceptsTable,
  courses,
  evidences,
  focusPoints as focusPointsTable,
  sources,
} from "@/lib/db/schema";
import { DEMO_COURSE } from "@/lib/demo-course";
import type {
  KnowledgeConcept,
  KnowledgeCourse,
  KnowledgeFocusPoint,
} from "@/lib/knowledge-types";
import { SESSION_COOKIE_NAME } from "@/lib/security/session";

export const dynamic = "force-dynamic";

type CoursePageProps = {
  params: Promise<{ id: string }>;
};

export default async function CoursePage({ params }: CoursePageProps) {
  const { id } = await params;

  if (id === "demo") {
    return <KnowledgeScreen course={DEMO_COURSE} />;
  }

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
      <div className="screen">
        <StatusBar />
        <TopBar backHref="/" title="课程不存在" />
        <main className="page">
          <h1 className="hero-title">课程不存在</h1>
          <p className="hero-sub">
            当前课程不存在，或不属于本次匿名会话。
          </p>
          <Link
            className="btn btn--primary btn--block"
            href="/create"
            style={{ marginTop: 20 }}
          >
            创建新课程
          </Link>
        </main>
      </div>
    );
  }

  const conceptRows = db
    .select()
    .from(conceptsTable)
    .where(eq(conceptsTable.courseId, id))
    .all();

  const sourceRows = db
    .select({
      conceptId: conceptEvidences.conceptId,
      sourceId: sources.id,
      sourceType: sources.type,
      pageNumber: sources.pageNumber,
      paragraphIndex: sources.paragraphIndex,
      title: sources.title,
      text: sources.text,
    })
    .from(conceptEvidences)
    .innerJoin(evidences, eq(conceptEvidences.evidenceId, evidences.id))
    .innerJoin(sources, eq(evidences.sourceId, sources.id))
    .where(eq(evidences.courseId, id))
    .all();

  const sourcesByConcept = new Map<
    string,
    Array<(typeof sourceRows)[number]>
  >();

  for (const source of sourceRows) {
    const list = sourcesByConcept.get(source.conceptId) ?? [];
    list.push(source);
    sourcesByConcept.set(source.conceptId, list);
  }

  const concepts: KnowledgeConcept[] = conceptRows.map((concept) => ({
    id: concept.id,
    name: concept.name,
    summary: concept.summary,
    masteryState: concept.masteryState,
    masteryScore: Math.round(
      concept.masteryScore <= 1 ? concept.masteryScore * 100 : concept.masteryScore,
    ),
    sources: (sourcesByConcept.get(concept.id) ?? []).map((source) => ({
      id: source.sourceId,
      type: source.sourceType,
      location:
        source.sourceType === "slide"
          ? `PPT ${source.pageNumber ?? "?"}`
          : `笔记 ${(source.paragraphIndex ?? 0) + 1}`,
      quote: source.text.slice(0, 220),
      note: source.title ?? undefined,
    })),
  }));

  const focusRows = db
    .select()
    .from(focusPointsTable)
    .where(eq(focusPointsTable.courseId, id))
    .all();
  const focusPoints: KnowledgeFocusPoint[] = focusRows
    .map((row) => {
      let reasons: string[] = [];

      try {
        const parsed = JSON.parse(row.reasonsJson) as unknown;

        if (Array.isArray(parsed)) {
          reasons = parsed.filter(
            (reason): reason is string => typeof reason === "string",
          );
        }
      } catch {
        reasons = [];
      }

      return {
        conceptId: row.conceptId,
        score: Math.round(row.score),
        level:
          row.score >= 70
            ? ("high" as const)
            : row.score >= 45
              ? ("medium" as const)
              : ("low" as const),
        reasons,
      };
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, 3);

  const knowledgeCourse: KnowledgeCourse = {
    id: course.id,
    name: course.name,
    meta: `${concepts.length} 个概念 · ${focusPoints.length} 个重点候选`,
    concepts,
    focusPoints,
  };

  return <KnowledgeScreen course={knowledgeCourse} />;
}
