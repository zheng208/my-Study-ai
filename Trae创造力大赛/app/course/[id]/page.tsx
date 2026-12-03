import Link from "next/link";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  conceptEvidences,
  concepts as conceptsTable,
  courses,
  evidences,
  focusPoints,
  sources,
} from "@/lib/db/schema";
import { SESSION_COOKIE_NAME } from "@/lib/security/session";
import { KnowledgeScreen } from "@/components/knowledge-screen";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
};

type ConceptSourceRef = {
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
  title: string | null;
  text: string;
};

type SerializedConcept = {
  id: string;
  name: string;
  summary: string;
  masteryState: "unlearned" | "fuzzy" | "confused" | "mastered";
  masteryScore: number;
  sources: ConceptSourceRef[];
};

type SerializedFocusPoint = {
  id: string;
  conceptId: string;
  conceptName: string;
  score: number;
  reasons: string[];
  sources: ConceptSourceRef[];
};

type CoursePayload = {
  id: string;
  name: string;
  school: string | null;
  status: string;
  isDemo: boolean;
  conceptCount: number;
  focusCount: number;
  concepts: SerializedConcept[];
  focusPoints: SerializedFocusPoint[];
};

export default async function CoursePage({ params }: Props) {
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

  if (!course || course.status === "deleted") {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col gap-4 px-4 py-10">
        <Link className="text-sm text-ink-secondary" href="/">
          ‹ 返回首页
        </Link>
        <h1 className="text-[30px] leading-[38px] font-semibold">课程不存在</h1>
        <p className="text-base leading-[26px] text-ink-secondary">
          当前课程不存在，或不属于本次匿名会话。
        </p>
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
    .from(conceptsTable)
    .where(eq(conceptsTable.courseId, id))
    .all();

  const sourceJoinRows = db
    .select({
      conceptId: conceptEvidences.conceptId,
      sourceId: evidences.sourceId,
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

  const sourcesByConcept = new Map<string, ConceptSourceRef[]>();
  for (const row of sourceJoinRows) {
    const list = sourcesByConcept.get(row.conceptId) ?? [];
    list.push({
      type: row.sourceType,
      pageNumber: row.pageNumber,
      paragraphIndex: row.paragraphIndex,
      title: row.title,
      text: row.text,
    });
    sourcesByConcept.set(row.conceptId, list);
  }

  const conceptSourceIdsByConcept = new Map<string, string[]>();
  for (const row of sourceJoinRows) {
    const list = conceptSourceIdsByConcept.get(row.conceptId) ?? [];
    list.push(row.sourceId);
    conceptSourceIdsByConcept.set(row.conceptId, list);
  }

  const focusRows = db
    .select()
    .from(focusPoints)
    .where(eq(focusPoints.courseId, id))
    .orderBy(focusPoints.score)
    .all()
    .reverse();

  const concepts: SerializedConcept[] = conceptRows.map((c) => ({
    id: c.id,
    name: c.name,
    summary: c.summary,
    masteryState: c.masteryState,
    masteryScore: c.masteryScore,
    sources: sourcesByConcept.get(c.id) ?? [],
  }));

  const focusPointsList: SerializedFocusPoint[] = focusRows.map((fp) => {
    const concept = conceptRows.find((c) => c.id === fp.conceptId);
    const srcIds = conceptSourceIdsByConcept.get(fp.conceptId) ?? [];
    const fps = new Set(srcIds);
    const sourceList: ConceptSourceRef[] = [];
    for (const row of sourceJoinRows) {
      if (row.conceptId === fp.conceptId && fps.has(row.sourceId)) {
        if (!sourceList.some((s) => s.type === row.sourceType && (s.pageNumber ?? s.paragraphIndex) === (row.pageNumber ?? row.paragraphIndex))) {
          sourceList.push({
            type: row.sourceType,
            pageNumber: row.pageNumber,
            paragraphIndex: row.paragraphIndex,
            title: row.title,
            text: row.text,
          });
        }
      }
    }

    return {
      id: fp.id,
      conceptId: fp.conceptId,
      conceptName: concept?.name ?? "概念",
      score: fp.score,
      reasons: JSON.parse(fp.reasonsJson) as string[],
      sources: sourceList,
    };
  });

  const payload: CoursePayload = {
    id: course.id,
    name: course.name,
    school: course.school,
    status: course.status,
    isDemo: course.isDemo,
    conceptCount: concepts.length,
    focusCount: focusPointsList.length,
    concepts,
    focusPoints: focusPointsList,
  };

  return <KnowledgeScreen data={payload} />;
}
