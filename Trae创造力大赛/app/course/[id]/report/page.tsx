import Link from "next/link";
import { cookies } from "next/headers";
import { and, desc, eq } from "drizzle-orm";
import { StatusBar, TopBar } from "@/components/chrome";
import { ReportScreen } from "@/components/report-screen";
import type { EvidenceItem } from "@/components/evidence-drawer";
import { db } from "@/lib/db";
import { courses, reports, sources } from "@/lib/db/schema";
import { DEMO_COURSE } from "@/lib/demo-course";
import { parseTutorReport } from "@/lib/tutor/report";
import { SESSION_COOKIE_NAME } from "@/lib/security/session";

export const dynamic = "force-dynamic";

type ReportPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ReportPage({ params }: ReportPageProps) {
  const { id } = await params;

  if (id === "demo") {
    return (
      <ReportScreen
        courseId={id}
        courseName={DEMO_COURSE.name}
        report={null}
        sourceMap={{}}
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

  const reportRow = db
    .select()
    .from(reports)
    .where(eq(reports.courseId, id))
    .orderBy(desc(reports.createdAt))
    .get();
  const report = reportRow
    ? parseTutorReport(reportRow.statusJson, reportRow.actionsJson)
    : null;
  const sourceRows = db
    .select()
    .from(sources)
    .where(eq(sources.courseId, id))
    .all();
  const sourceMap: Record<string, EvidenceItem> = {};

  for (const source of sourceRows) {
    const isSlide = source.type === "slide";
    sourceMap[source.id] = {
      sourceId: source.id,
      type: source.type,
      location: isSlide
        ? `PPT ${source.pageNumber ?? "?"}`
        : `笔记 ${(source.paragraphIndex ?? 0) + 1}`,
      quote: source.text.slice(0, 220),
      note: isSlide
        ? source.title ?? `课件原文 · 第 ${source.pageNumber ?? "?"} 页`
        : `笔记原文 · 第 ${(source.paragraphIndex ?? 0) + 1} 段`,
    };
  }

  return (
    <ReportScreen
      courseId={id}
      courseName={course.name}
      report={report}
      sourceMap={sourceMap}
    />
  );
}
