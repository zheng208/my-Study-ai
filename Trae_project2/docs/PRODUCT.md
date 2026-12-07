# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + TypeScript + Vite responsive web application, with an optional same-origin serverless AI proxy. The UI must also be specified in a framework-neutral way so OpenDesign can produce a complete visual design before implementation.

## Users

Primary users are Chinese university students preparing for course-design, competition, laboratory-project, or graduation defenses. They usually have project material but are unsure what an examiner will challenge, whether their claims have evidence, and whether changes made during practice actually improve their answers.

They use the product shortly before a defense, often in a library, dormitory, classroom, or lab. They need focused, low-friction practice rather than an open-ended AI conversation.

## Product Purpose

DefenseLoop（答辩雷达）helps a student rehearse a project defense from their own project materials and rubric. It asks grounded questions, points to missing evidence, produces an explainable practice report, and compares two practice rounds using the same question and scoring baseline.

Success means a student can complete a materially grounded rehearsal, identify concrete evidence gaps, and see understandable improvement without the interface pretending to be a real examiner.

## Positioning

This is not a generic interview-question generator or answer ghostwriter. Its distinctive mechanism is the evidence chain: every question is traceable to the student's material or rubric, every follow-up points to a specific missing piece of evidence, and second-round progress is comparable because the primary questions and evidence criteria remain fixed.

## Operating Context

- The student pastes a project summary, goals, implementation, results, personal contribution, known weaknesses, and rubric items.
- The app generates 8–10 grounded questions and asks them one at a time.
- The student answers in text; a follow-up may be asked when a key evidence point is missing.
- A report explains four dimensions: technical logic, evidence sufficiency, innovation expression, and risk response.
- A second round reuses the same primary questions and scoring basis.
- Practice records persist locally in the browser.
- AI feedback is practice support, not a teacher's official grade.
- The product must work without an account and must not require uploading confidential materials.

## Capabilities and Constraints

- Responsive web experience for desktop and mobile.
- Four core screens: new practice, simulated defense, report, and round comparison.
- Supporting screens: history/settings, privacy, and about.
- Text workflow is complete; voice input is not a P0 dependency.
- Every question must show a visible material or rubric basis.
- Expected evidence must not be revealed before the student answers.
- A round contains 8–10 primary questions and at most three follow-ups.
- Scores and deltas must be deterministic and explainable.
- The product must distinguish missing evidence, skipped answers, and failed AI assessment.
- AI service failures must never result in fabricated scores or reports.
- Example content must be explicitly marked as synthetic.
- PDF and DOCX parsing, accounts, cloud sync, payments, and multiplayer defense are out of scope for P0.

## Brand Commitments

- Product name: 答辩雷达（DefenseLoop）.
- Voice: direct, calm, specific, and respectful. It should tell the student what evidence is weak without shaming them.
- The interface must not look or read like a generic AI chatbot, “AI magic” landing page, or gaming leaderboard.
- The interface must lead with the student's project material, questions, answers, and evidence states rather than an assistant persona.
- AI limitations and privacy boundaries must be visible at the moments they matter.

## Evidence on Hand

- Complete product requirements: `答辩雷达-产品需求文档.md`.
- Technical design: `答辩雷达-技术设计文档.md`.
- Competition strategy: `TRAE全国大学生创造力大赛参赛分析.md`.
- A synthetic example project is specified in the PRD appendix.

There are no real user testimonials, usage metrics, institutional endorsements, or verified outcome claims yet. Future UI work must not fabricate them.

## Product Principles

1. Material first: questions must remain anchored to the student's own project.
2. Evidence over polish: specific support matters more than long or fluent answers.
3. Explain, do not ghostwrite: the product identifies gaps and gives direction, not ready-to-memorize answers.
4. Comparable progress: the second round preserves the same baseline.
5. Recoverable practice: local work is saved, and a failed model call never destroys the session.

## Accessibility & Inclusion

The experience should meet WCAG 2.1 AA for the primary flow. It must support keyboard-only use, visible focus, readable contrast, text alternatives for charts, touch targets of at least 44px, and a coherent 375px mobile layout. Charts and evidence states cannot rely on color alone.
