import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  conceptEvidences,
  concepts,
  courses,
  evidences,
  sources,
  tutorSessions,
  tutorTurns,
} from "@/lib/db/schema";
import type {
  MaterialSource,
  QuestionGeneration,
  TutorDiagnosisPayload,
  TutorSource,
} from "./types";

export type ConceptSourceRow = {
  id: string;
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
  title: string | null;
  text: string;
};

export function getCourseForSession(courseId: string, sessionId: string) {
  return db
    .select()
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.sessionId, sessionId)))
    .get();
}

export function getConceptForCourse(courseId: string, conceptId: string) {
  return db
    .select()
    .from(concepts)
    .where(and(eq(concepts.id, conceptId), eq(concepts.courseId, courseId)))
    .get();
}

export function getConceptSources(
  courseId: string,
  conceptId: string,
): ConceptSourceRow[] {
  const rows = db
    .select({
      id: sources.id,
      type: sources.type,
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
        eq(evidences.courseId, courseId),
        eq(conceptEvidences.conceptId, conceptId),
      ),
    )
    .all();

  const unique = new Map<string, ConceptSourceRow>();

  for (const row of rows) {
    if (!unique.has(row.id)) {
      unique.set(row.id, {
        ...row,
        type: row.type as "slide" | "note",
      });
    }
  }

  return Array.from(unique.values());
}

export function getAllCourseSources(courseId: string): ConceptSourceRow[] {
  return db
    .select({
      id: sources.id,
      type: sources.type,
      pageNumber: sources.pageNumber,
      paragraphIndex: sources.paragraphIndex,
      title: sources.title,
      text: sources.text,
    })
    .from(sources)
    .where(eq(sources.courseId, courseId))
    .all()
    .map((row) => ({
      ...row,
      type: row.type as "slide" | "note",
    }));
}

export function toTutorSource(source: ConceptSourceRow): TutorSource {
  const location =
    source.type === "slide"
      ? `PPT ${source.pageNumber ?? "?"}`
      : `笔记 ${(source.paragraphIndex ?? 0) + 1}`;
  const note =
    source.type === "slide"
      ? source.title ?? `课件原文 · 第 ${source.pageNumber ?? "?"} 页`
      : `笔记原文 · 第 ${(source.paragraphIndex ?? 0) + 1} 段`;

  return {
    id: source.id,
    type: source.type,
    location,
    quote: source.text.slice(0, 220),
    note,
  };
}

export function toMaterialSource(source: ConceptSourceRow): MaterialSource {
  return {
    id: source.id,
    label:
      source.type === "slide"
        ? `PPT ${source.pageNumber ?? "?"}`
        : `笔记 ${(source.paragraphIndex ?? 0) + 1}`,
    text: source.text,
  };
}

export function getOwnedTutorSession(tutorSessionId: string, sessionId: string) {
  const tutorSession = db
    .select()
    .from(tutorSessions)
    .where(eq(tutorSessions.id, tutorSessionId))
    .get();

  if (!tutorSession) {
    return null;
  }

  const course = getCourseForSession(tutorSession.courseId, sessionId);

  if (!course) {
    return null;
  }

  return { tutorSession, course };
}

export type StoredQuestion = QuestionGeneration & { kind: "question" };

export function parseStoredDiagnosis(
  diagnosisJson: string | null,
): TutorDiagnosisPayload | null {
  if (!diagnosisJson) {
    return null;
  }

  try {
    const parsed = JSON.parse(diagnosisJson) as {
      kind?: string;
      response?: TutorDiagnosisPayload;
    };

    if (parsed.kind !== "diagnosis" || !parsed.response) {
      return null;
    }

    return parsed.response;
  } catch {
    return null;
  }
}

export function getStoredQuestion(tutorSessionId: string): StoredQuestion | null {
  const turns = db
    .select()
    .from(tutorTurns)
    .where(
      and(
        eq(tutorTurns.sessionId, tutorSessionId),
        eq(tutorTurns.role, "tutor"),
      ),
    )
    .orderBy(tutorTurns.createdAt)
    .all();

  for (const turn of turns) {
    if (!turn.diagnosisJson) {
      continue;
    }

    try {
      const parsed = JSON.parse(turn.diagnosisJson) as Partial<StoredQuestion>;

      if (
        parsed.kind === "question" &&
        typeof parsed.question === "string" &&
        Array.isArray(parsed.expectedPoints) &&
        Array.isArray(parsed.hints) &&
        typeof parsed.explanation === "string" &&
        Array.isArray(parsed.sourceIds)
      ) {
        return parsed as StoredQuestion;
      }
    } catch {
      continue;
    }
  }

  return null;
}
