import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  concepts as conceptsTable,
  reports,
  tutorSessions,
  tutorTurns,
} from "@/lib/db/schema";
import {
  getAllCourseSources,
  getConceptForCourse,
  getConceptSources,
  getOwnedTutorSession,
  parseStoredDiagnosis,
} from "@/lib/tutor/data";
import {
  calculateMasteryObservation,
  classifyMastery,
  updateMasteryScore,
} from "@/lib/tutor/state-machine";
import { buildTutorReport, type ReportSource } from "@/lib/tutor/report";
import {
  createRequestId,
  elapsedMs,
  getModelName,
  logRequest,
} from "@/lib/logging";
import { isSameOrigin } from "@/lib/security/origin";
import { getSessionId } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const startedAt = performance.now();
  const requestId = createRequestId();

  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const sessionId = await getSessionId();

  if (!sessionId) {
    return NextResponse.json(
      { code: "SESSION_EXPIRED", message: "当前会话已失效，请重新开始" },
      { status: 401 },
    );
  }

  const owned = getOwnedTutorSession(id, sessionId);

  if (!owned) {
    return NextResponse.json(
      { code: "SESSION_NOT_FOUND", message: "复习会话不存在" },
      { status: 404 },
    );
  }

  const existingReport = db
    .select()
    .from(reports)
    .where(eq(reports.tutorSessionId, id))
    .get();

  if (existingReport) {
    return NextResponse.json({ reportId: existingReport.id });
  }

  const turns = db
    .select()
    .from(tutorTurns)
    .where(eq(tutorTurns.sessionId, id))
    .orderBy(desc(tutorTurns.createdAt))
    .all();
  const latestDiagnosis = turns
    .filter((turn) => turn.role === "student")
    .map((turn) => parseStoredDiagnosis(turn.diagnosisJson))
    .find((diagnosis) => diagnosis !== null);

  if (!latestDiagnosis) {
    return NextResponse.json(
      { code: "TUTOR_INCOMPLETE", message: "请先完成至少一次回答" },
      { status: 409 },
    );
  }

  const concept = getConceptForCourse(
    owned.course.id,
    owned.tutorSession.conceptId,
  );

  if (!concept) {
    return NextResponse.json(
      { code: "CONCEPT_NOT_FOUND", message: "概念不存在" },
      { status: 404 },
    );
  }

  const observation = calculateMasteryObservation(
    latestDiagnosis.result,
    owned.tutorSession.hintLevel,
    Math.max(owned.tutorSession.attempt, 1),
  );
  const newScore = updateMasteryScore(concept.masteryScore, observation);
  const newState = classifyMastery(
    newScore,
    latestDiagnosis.misconceptions.length > 0,
  );
  const allConcepts = db
    .select()
    .from(conceptsTable)
    .where(eq(conceptsTable.courseId, owned.course.id))
    .all();
  const reportConcepts = allConcepts.map((item) => {
    const score = item.id === concept.id ? newScore : item.masteryScore;
    const state = item.id === concept.id ? newState : item.masteryState;

    return {
      id: item.id,
      name: item.name,
      state,
      score: Math.round(score * 100),
    };
  });
  const weakest = reportConcepts.reduce((current, item) =>
    item.score < current.score ? item : current,
  );
  const conceptSources = getConceptSources(owned.course.id, concept.id);
  const sourceRows =
    conceptSources.length > 0
      ? conceptSources
      : getAllCourseSources(owned.course.id);
  const reportSources: ReportSource[] = sourceRows.map((source) => ({
    id: source.id,
    location:
      source.type === "slide"
        ? `PPT ${source.pageNumber ?? "?"}`
        : `笔记 ${(source.paragraphIndex ?? 0) + 1}`,
    quote: source.text,
  }));
  const report = buildTutorReport({
    concepts: reportConcepts,
    weakestConceptId: weakest.id,
    weakestConceptName: weakest.name,
    weakestConceptState: weakest.state,
    sources: reportSources,
  });
  const reportId = randomUUID();
  const now = new Date();

  db.transaction((tx) => {
    tx.update(conceptsTable)
      .set({
        masteryScore: newScore,
        masteryState: newState,
      })
      .where(eq(conceptsTable.id, concept.id))
      .run();

    tx.insert(reports)
      .values({
        id: reportId,
        courseId: owned.course.id,
        tutorSessionId: id,
        statusJson: JSON.stringify(report.status),
        actionsJson: JSON.stringify(report.actions),
        createdAt: now,
      })
      .run();

    tx.update(tutorSessions)
      .set({ state: "completed" })
      .where(eq(tutorSessions.id, id))
      .run();
  });

  logRequest({
    requestId,
    courseId: owned.course.id,
    stage: "tutor_finish",
    durationMs: elapsedMs(startedAt),
    model: getModelName(),
  });

  return NextResponse.json({ reportId });
}
