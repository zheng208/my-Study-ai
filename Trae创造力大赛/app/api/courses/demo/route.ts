import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  conceptEvidences,
  concepts,
  courses,
  evidences,
  focusPoints,
  sources,
} from "@/lib/db/schema";
import { ensureSession } from "@/lib/security/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type DemoSource = {
  id: string;
  type: "slide" | "note";
  pageNumber: number | null;
  paragraphIndex: number | null;
  title: string | null;
  text: string;
};

type DemoConcept = {
  id: string;
  name: string;
  summary: string;
  sourceIds: string[];
};

type DemoFocusPoint = {
  conceptId: string;
  score: number;
  reasons: string[];
};

type DemoPayload = {
  version: number;
  label: string;
  course: { name: string; school: string };
  sources: DemoSource[];
  concepts: DemoConcept[];
  focusPoints: DemoFocusPoint[];
};

export async function POST() {
  const sessionId = await ensureSession();

  let payload: DemoPayload;
  try {
    const filePath = join(process.cwd(), "public", "demo", "dynamic-programming.json");
    const raw = readFileSync(filePath, "utf-8");
    payload = JSON.parse(raw) as DemoPayload;
  } catch {
    return NextResponse.json(
      { error: "DEMO_UNAVAILABLE", message: "演示数据不可用" },
      { status: 500 },
    );
  }

  const courseId = randomUUID();
  const now = new Date();

  const sourceIdMap = new Map<string, string>();
  const conceptIdMap = new Map<string, string>();

  db.transaction(() => {
    db.insert(courses)
      .values({
        id: courseId,
        sessionId,
        name: payload.course.name,
        school: payload.course.school,
        status: "ready",
        isDemo: true,
        createdAt: now,
      })
      .run();

    for (const s of payload.sources) {
      const newId = randomUUID();
      sourceIdMap.set(s.id, newId);
      db.insert(sources)
        .values({
          id: newId,
          courseId,
          type: s.type,
          pageNumber: s.pageNumber,
          paragraphIndex: s.paragraphIndex,
          title: s.title,
          text: s.text,
        })
        .run();
    }

    for (const c of payload.concepts) {
      const newId = randomUUID();
      conceptIdMap.set(c.id, newId);
      db.insert(concepts)
        .values({
          id: newId,
          courseId,
          name: c.name,
          summary: c.summary,
          masteryState: "unlearned",
          masteryScore: 0,
        })
        .run();
    }

    for (const c of payload.concepts) {
      const newConceptId = conceptIdMap.get(c.id);
      if (!newConceptId) continue;
      for (const srcId of c.sourceIds || []) {
        const newSourceId = sourceIdMap.get(srcId);
        if (!newSourceId) continue;
        const newEvidenceId = randomUUID();
        db.insert(evidences)
          .values({
            id: newEvidenceId,
            courseId,
            sourceId: newSourceId,
            quote: "",
          })
          .run();
        db.insert(conceptEvidences)
          .values({
            conceptId: newConceptId,
            evidenceId: newEvidenceId,
          })
          .run();
      }
    }

    for (const fp of payload.focusPoints) {
      const mappedConceptId = conceptIdMap.get(fp.conceptId);
      if (!mappedConceptId) continue;
      db.insert(focusPoints)
        .values({
          id: randomUUID(),
          courseId,
          conceptId: mappedConceptId,
          score: fp.score,
          reasonsJson: JSON.stringify(fp.reasons),
        })
        .run();
    }
  });

  return NextResponse.json({ courseId, demo: true });
}
