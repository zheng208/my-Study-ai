import Link from "next/link";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { StatusBar, TopBar } from "@/components/chrome";
import { TutorScreen } from "@/components/tutor-screen";
import { db } from "@/lib/db";
import {
  conceptEvidences,
  concepts as conceptsTable,
  courses,
  evidences,
  sources,
} from "@/lib/db/schema";
import { DEMO_COURSE } from "@/lib/demo-course";
import type { EvidenceItem } from "@/components/evidence-drawer";
import { SESSION_COOKIE_NAME } from "@/lib/security/session";

export const dynamic = "force-dynamic";

type TutorPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ concept?: string }>;
};

function missingCourse() {
  return (
    <div className="screen">
      <StatusBar />
      <TopBar backHref="/" title="课程不存在" />
      <main className="page">
        <h1 className="hero-title">课程不存在</h1>
        <p className="hero-sub">当前课程不存在，或不属于本次匿名会话。</p>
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

export default async function TutorPage({
  params,
  searchParams,
}: TutorPageProps) {
  const { id } = await params;
  const { concept: conceptQuery } = await searchParams;

  if (id === "demo") {
    const demoConcept =
      DEMO_COURSE.concepts.find((item) => item.id === conceptQuery) ??
      DEMO_COURSE.concepts[1] ??
      DEMO_COURSE.concepts[0];

    if (!demoConcept) {
      return missingCourse();
    }

    return (
      <TutorScreen
        concept={{
          id: demoConcept.id,
          name: demoConcept.name,
          summary: demoConcept.summary,
          masteryState: demoConcept.masteryState,
        }}
        courseId={id}
        courseName={DEMO_COURSE.name}
        demo
        sources={demoConcept.sources.map((source) => ({
          sourceId: source.id,
          type: source.type,
          location: source.location,
          quote: source.quote,
          note: source.note,
        }))}
      />
    );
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
    return missingCourse();
  }

  const conceptRows = db
    .select()
    .from(conceptsTable)
    .where(eq(conceptsTable.courseId, id))
    .all();

  if (conceptRows.length === 0) {
    return (
      <div className="screen">
        <StatusBar />
        <TopBar backHref={`/course/${id}`} title={course.name} />
        <main className="page">
          <h1 className="hero-title">还没有可复习的概念</h1>
          <p className="hero-sub">请返回知识地图，等待课程生成完成后再试。</p>
          <Link
            className="btn btn--primary btn--block"
            href={`/course/${id}`}
            style={{ marginTop: 20 }}
          >
            返回知识地图
          </Link>
        </main>
      </div>
    );
  }

  const selectedConcept =
    conceptRows.find((item) => item.id === conceptQuery) ??
    [...conceptRows].sort(
      (left, right) => left.masteryScore - right.masteryScore,
    )[0];

  const sourceRows = db
    .select({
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
    .where(
      and(
        eq(evidences.courseId, id),
        eq(conceptEvidences.conceptId, selectedConcept.id),
      ),
    )
    .all();

  const uniqueSources = new Map<string, EvidenceItem>();

  for (const source of sourceRows) {
    if (uniqueSources.has(source.sourceId)) {
      continue;
    }

    const isSlide = source.sourceType === "slide";
    uniqueSources.set(source.sourceId, {
      sourceId: source.sourceId,
      type: source.sourceType,
      location: isSlide
        ? `PPT ${source.pageNumber ?? "?"}`
        : `笔记 ${(source.paragraphIndex ?? 0) + 1}`,
      quote: source.text.slice(0, 220),
      note: isSlide
        ? source.title ?? `课件原文 · 第 ${source.pageNumber ?? "?"} 页`
        : `笔记原文 · 第 ${(source.paragraphIndex ?? 0) + 1} 段`,
    });
  }

  return (
    <TutorScreen
      concept={{
        id: selectedConcept.id,
        name: selectedConcept.name,
        summary: selectedConcept.summary,
        masteryState: selectedConcept.masteryState,
      }}
      courseId={id}
      courseName={course.name}
      sources={Array.from(uniqueSources.values())}
    />
  );
}
