import Link from "next/link";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { concepts, courses, tutorSessions, tutorTurns } from "@/lib/db/schema";
import { SESSION_COOKIE_NAME } from "@/lib/security/session";
import { TutorScreen } from "@/components/tutor-screen";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ concept?: string; session?: string }>;
};

export default async function TutorPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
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
    .orderBy(concepts.id)
    .all();

  let existingSession: {
    id: string;
    conceptId: string;
    conceptName: string;
    state: string;
    attempt: number;
    turns: Array<{ role: "tutor" | "student"; content: string; diagnosis: string | null; createdAt: number }>;
  } | null = null;

  if (sp.session) {
    const ts = db
      .select()
      .from(tutorSessions)
      .where(eq(tutorSessions.id, sp.session))
      .get();
    if (ts && ts.courseId === id) {
      const concept = conceptRows.find((c) => c.id === ts.conceptId);
      const turns = db
        .select()
        .from(tutorTurns)
        .where(eq(tutorTurns.sessionId, ts.id))
        .orderBy(tutorTurns.createdAt)
        .all()
        .map((t) => ({
          role: t.role,
          content: t.content,
          diagnosis: t.diagnosisJson,
          createdAt: t.createdAt.getTime(),
        }));
      existingSession = {
        id: ts.id,
        conceptId: ts.conceptId,
        conceptName: concept?.name ?? "概念",
        state: ts.state,
        attempt: ts.attempt,
        turns,
      };
    }
  }

  const initialConceptId = sp.concept ?? existingSession?.conceptId ?? null;

  return (
    <TutorScreen
      courseId={id}
      courseName={course.name}
      concepts={conceptRows.map((c) => ({
        id: c.id,
        name: c.name,
        masteryState: c.masteryState,
        masteryScore: c.masteryScore,
      }))}
      initialConceptId={initialConceptId}
      existingSession={existingSession}
    />
  );
}
