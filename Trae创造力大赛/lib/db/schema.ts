import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull(),
});

export const courses = sqliteTable(
  "courses",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    school: text("school"),
    status: text("status", { enum: ["processing", "ready", "failed", "deleted"] })
      .notNull()
      .default("processing"),
    isDemo: integer("is_demo", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("courses_session_idx").on(table.sessionId)],
);

export const sources = sqliteTable(
  "sources",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    type: text("type", { enum: ["slide", "note"] }).notNull(),
    pageNumber: integer("page_number"),
    paragraphIndex: integer("paragraph_index"),
    title: text("title"),
    text: text("text").notNull(),
  },
  (table) => [index("sources_course_idx").on(table.courseId)],
);

export const concepts = sqliteTable(
  "concepts",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    summary: text("summary").notNull(),
    masteryState: text("mastery_state", {
      enum: ["unlearned", "fuzzy", "confused", "mastered"],
    })
      .notNull()
      .default("unlearned"),
    masteryScore: real("mastery_score").notNull().default(0),
  },
  (table) => [index("concepts_course_idx").on(table.courseId)],
);

export const evidences = sqliteTable(
  "evidences",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    quote: text("quote").notNull(),
    relevance: real("relevance").notNull().default(0),
  },
  (table) => [index("evidences_course_idx").on(table.courseId)],
);

export const conceptEvidences = sqliteTable(
  "concept_evidences",
  {
    conceptId: text("concept_id")
      .notNull()
      .references(() => concepts.id, { onDelete: "cascade" }),
    evidenceId: text("evidence_id")
      .notNull()
      .references(() => evidences.id, { onDelete: "cascade" }),
    role: text("role"),
  },
  (table) => [primaryKey({ columns: [table.conceptId, table.evidenceId] })],
);

export const focusPoints = sqliteTable(
  "focus_points",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    conceptId: text("concept_id")
      .notNull()
      .references(() => concepts.id, { onDelete: "cascade" }),
    score: real("score").notNull().default(0),
    reasonsJson: text("reasons_json").notNull(),
  },
  (table) => [index("focus_points_course_idx").on(table.courseId)],
);

export const retrievalChunks = sqliteTable(
  "retrieval_chunks",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    embeddingJson: text("embedding_json"),
  },
  (table) => [index("retrieval_chunks_course_idx").on(table.courseId)],
);

export const qaMessages = sqliteTable(
  "qa_messages",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: text("content").notNull(),
    citationsJson: text("citations_json"),
    coverage: text("coverage", { enum: ["full", "partial", "none"] }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("qa_messages_course_idx").on(table.courseId)],
);

export const tutorSessions = sqliteTable(
  "tutor_sessions",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    conceptId: text("concept_id")
      .notNull()
      .references(() => concepts.id, { onDelete: "cascade" }),
    state: text("state", {
      enum: ["question", "awaiting_answer", "diagnose", "hint", "awaiting_retry", "reveal", "completed"],
    })
      .notNull()
      .default("question"),
    attempt: integer("attempt").notNull().default(0),
    hintLevel: integer("hint_level").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("tutor_sessions_course_idx").on(table.courseId)],
);

export const tutorTurns = sqliteTable(
  "tutor_turns",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => tutorSessions.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["tutor", "student"] }).notNull(),
    content: text("content").notNull(),
    diagnosisJson: text("diagnosis_json"),
    citationsJson: text("citations_json"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("tutor_turns_session_idx").on(table.sessionId)],
);

export const reports = sqliteTable(
  "reports",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    tutorSessionId: text("tutor_session_id").references(() => tutorSessions.id, {
      onDelete: "set null",
    }),
    statusJson: text("status_json").notNull(),
    actionsJson: text("actions_json").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("reports_course_idx").on(table.courseId)],
);

export type Course = typeof courses.$inferSelect;
export type NewCourse = typeof courses.$inferInsert;
export type Concept = typeof concepts.$inferSelect;
export type Source = typeof sources.$inferSelect;
