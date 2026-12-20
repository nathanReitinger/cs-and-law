// Storage for Is This Hacking? A port of the class version's db.py to a Durable Object's
// own SQLite database: one room (the public room, or one class session) per database.
//
// Everything is read into memory the first time the room is used after waking, and each
// change is written through to SQLite as it happens, so polls never scan tables. The
// results the instructor's dashboard polls for are computed once per change and reused.
//
// Nothing here knows who a student is: a participant is a random ID from a cookie, plus
// when it first showed up.

import seedFile from "./questions.json" with { type: "json" };

export const KINDS = ["warmup", "scenario"];
// What the real case came to: called hacking, not hacking, or still unsettled.
export const VERDICTS = ["hacking", "not", "unsettled", ""];

export const DEFAULT_SETTINGS = {
  course: "Computer Science and Law",
  title: "Is this hacking?",
  intro: "One scenario at a time. For each, answer yes or no. Go with your gut. We’ll argue about it in class.",
  frame: "Is it hacking?",
  warmup_label: "First, about you",
  warmup_next: "On every question that follows, you’ll be asked whether the behavior described is hacking or not.",
  scale_low: "Clearly not hacking",
  scale_mid: "Questions of authorization",
  scale_high: "Clearly hacking",
  group_notes: JSON.stringify({
    "Really just not": "Using a site the way it lets you.",
    Scraping: "Copying what anyone can already see.",
    Unauthorized: "Getting at things you weren’t given.",
    "Good question": "Bugs, glitches, and side effects.",
    "Malicious intent": "Getting in to do harm.",
  }),
  theme: "auto",
  font: "yalenew",
  text_size: "m",
  accepting: "1",
  shuffle: "1",
  share_results: "0",
};

// Every text field a question carries besides its id and group.
export const TEXT_FIELDS = [
  "tag", "title", "body", "extra", "notes", "case_name", "event", "legal_question", "outcome", "open_questions",
  "cite", "link",
];
const COLUMNS = ["kind", ...TEXT_FIELDS, "verdict", "grp", "hidden"];

// The class version's tables, minus hq_assets (the uploaded fonts) and the columns that
// only older versions used. WITHOUT ROWID keeps each write to one row: a table keyed on
// text otherwise writes its key's index as well.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS hq_settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS hq_questions (
    id             TEXT PRIMARY KEY,
    position       INTEGER NOT NULL,
    kind           TEXT NOT NULL DEFAULT 'scenario',
    tag            TEXT NOT NULL DEFAULT '',
    title          TEXT NOT NULL,
    body           TEXT NOT NULL DEFAULT '',
    extra          TEXT NOT NULL DEFAULT '',
    notes          TEXT NOT NULL DEFAULT '',
    case_name      TEXT NOT NULL DEFAULT '',
    event          TEXT NOT NULL DEFAULT '',
    legal_question TEXT NOT NULL DEFAULT '',
    outcome        TEXT NOT NULL DEFAULT '',
    open_questions TEXT NOT NULL DEFAULT '',
    cite           TEXT NOT NULL DEFAULT '',
    link           TEXT NOT NULL DEFAULT '',
    verdict        TEXT NOT NULL DEFAULT '',
    grp            TEXT NOT NULL DEFAULT '',
    hidden         INTEGER NOT NULL DEFAULT 0,
    updated_at     TEXT NOT NULL
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS hq_participants (
    id         TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    is_preview INTEGER NOT NULL DEFAULT 0
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS hq_answers (
    participant_id TEXT NOT NULL,
    question_id    TEXT NOT NULL,
    answer         TEXT NOT NULL,
    answered_at    TEXT NOT NULL,
    PRIMARY KEY (participant_id, question_id)
  ) WITHOUT ROWID`,
];

// Microseconds, as the class version stored them, so students who open the link in the
// same second still get numbered in the order they arrived. Never repeats or goes back.
let lastMicros = 0;
export function now() {
  let micros = Date.now() * 1000;
  if (micros <= lastMicros) micros = lastMicros + 1;
  lastMicros = micros;
  const iso = new Date(Math.floor(micros / 1000)).toISOString();
  return `${iso.slice(0, 19)}.${String(micros % 1000000).padStart(6, "0")}+00:00`;
}

function randomHex(bytes) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The starting questions in questions.json, ready to store. */
export function seedQuestions() {
  const items = Array.isArray(seedFile?.questions) ? seedFile.questions : [];
  return items.map((q) => {
    const item = {};
    for (const field of TEXT_FIELDS) item[field] = q[field] ?? "";
    item.id = q.id || `q-${randomHex(4)}`;
    item.kind = KINDS.includes(q.kind) ? q.kind : "scenario";
    item.verdict = VERDICTS.includes(q.verdict) ? q.verdict : "";
    item.group = q.group ?? "";
    item.hidden = Boolean(q.hidden);
    return item;
  });
}

// A question as the class version's list_questions() returned it, field for field.
function questionFromRow(row) {
  const kind = KINDS.includes(row.kind) ? row.kind : "scenario";
  return {
    id: row.id,
    kind,
    tag: row.tag,
    title: row.title,
    body: row.body,
    extra: row.extra,
    notes: row.notes,
    case_name: row.case_name,
    event: row.event,
    legal_question: row.legal_question,
    outcome: row.outcome,
    open_questions: row.open_questions,
    cite: row.cite,
    verdict: VERDICTS.includes(row.verdict) ? row.verdict : "",
    link: row.link,
    hidden: Boolean(row.hidden),
    group: kind === "warmup" ? "" : row.grp || "",
  };
}

// The row _replace() in db.py would store for a question.
function rowFromQuestion(q) {
  const kind = KINDS.includes(q.kind) ? q.kind : "scenario";
  const row = { kind };
  for (const field of TEXT_FIELDS) row[field] = q[field] ?? "";
  row.verdict = VERDICTS.includes(q.verdict) ? q.verdict : "";
  row.grp = kind === "warmup" ? "" : q.group ?? "";
  row.hidden = q.hidden ? 1 : 0;
  return row;
}

export class Store {
  constructor(storage) {
    this.storage = storage;
    this.sql = storage.sql;
    this.results_ = null; // what results() returned, until something changes
    this.payload_ = null; // the instructor's results, as JSON, until something changes
    this.version_ = null; // the student page's question version (worker.js), until the settings or questions change
    for (const statement of SCHEMA) this.sql.exec(statement);

    this.stored = {};
    for (const row of this.sql.exec("SELECT key, value FROM hq_settings")) this.stored[row.key] = row.value;
    if (this.stored.seeded !== "1") {
      // A new room: the starting questions, once. Default settings are not stored;
      // settings() fills them in, as get_settings() did.
      this.storage.transactionSync(() => {
        this.writeQuestions([], seedQuestions().map((q, position) => ({ q, position })));
        this.putSetting("seeded", "1");
      });
    }

    this.questions = this.sql
      .exec(`SELECT id, position, ${COLUMNS.join(", ")} FROM hq_questions ORDER BY position, id`)
      .toArray()
      .map(questionFromRow);

    // Participants in the order they arrived (the order the dashboard numbers them in).
    this.people = new Map();
    for (const row of this.sql.exec("SELECT id, created_at, is_preview FROM hq_participants ORDER BY created_at, id")) {
      this.people.set(row.id, { created_at: row.created_at, is_preview: Boolean(row.is_preview) });
    }
    this.answers = new Map(); // participant id -> Map(question id -> "yes" | "no")
    for (const row of this.sql.exec("SELECT participant_id, question_id, answer FROM hq_answers")) {
      let mine = this.answers.get(row.participant_id);
      if (!mine) this.answers.set(row.participant_id, (mine = new Map()));
      mine.set(row.question_id, row.answer);
    }
  }

  changed() {
    this.results_ = null;
    this.payload_ = null;
  }

  // ------------------------------------------------------------------- settings

  settings() {
    const merged = { ...DEFAULT_SETTINGS };
    for (const key of Object.keys(DEFAULT_SETTINGS)) if (key in this.stored) merged[key] = this.stored[key];
    return merged;
  }

  putSetting(key, value) {
    this.sql.exec(
      "INSERT INTO hq_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      key,
      value,
    );
    this.stored[key] = value;
  }

  setSettings(updates) {
    const current = this.settings();
    const keys = Object.keys(updates).filter((k) => current[k] !== updates[k]);
    if (!keys.length) return;
    this.storage.transactionSync(() => {
      for (const key of keys) this.putSetting(key, updates[key]);
    });
    this.changed();
    this.version_ = null;
  }

  // ------------------------------------------------------------------ questions

  listQuestions(includeHidden = false) {
    return includeHidden ? this.questions : this.questions.filter((q) => !q.hidden);
  }

  isVisibleQuestion(id) {
    return this.questions.some((q) => q.id === id && !q.hidden);
  }

  // Upserts the given questions at their positions, and deletes the removed ones with
  // their answers.
  writeQuestions(removed, items) {
    const ts = now();
    for (const id of removed) {
      this.sql.exec("DELETE FROM hq_answers WHERE question_id = ?", id);
      this.sql.exec("DELETE FROM hq_questions WHERE id = ?", id);
    }
    for (const { q, position } of items) {
      const row = rowFromQuestion(q);
      this.sql.exec(
        `INSERT INTO hq_questions (id, position, ${COLUMNS.join(", ")}, updated_at)
         VALUES (?, ?, ${COLUMNS.map(() => "?").join(", ")}, ?)
         ON CONFLICT (id) DO UPDATE SET position = excluded.position, ${COLUMNS.map((c) => `${c} = excluded.${c}`).join(", ")},
         updated_at = excluded.updated_at`,
        q.id,
        position,
        ...COLUMNS.map((c) => row[c]),
        ts,
      );
    }
  }

  /**
   * Make the question list exactly `items`, in that order. Questions missing from
   * `items` are deleted along with their answers. Returns the IDs that were deleted.
   * Only questions that changed, or moved, are written.
   */
  replaceQuestions(items) {
    const keep = new Set(items.map((q) => q.id));
    const removed = this.questions.filter((q) => !keep.has(q.id)).map((q) => q.id);
    const before = new Map(this.questions.map((q, position) => [q.id, { position, row: JSON.stringify(rowFromQuestion(q)) }]));
    const write = [];
    items.forEach((q, position) => {
      const old = before.get(q.id);
      if (!old || old.position !== position || old.row !== JSON.stringify(rowFromQuestion(q))) write.push({ q, position });
    });
    if (removed.length || write.length) {
      this.storage.transactionSync(() => this.writeQuestions(removed, write));
    }
    for (const id of removed) for (const mine of this.answers.values()) mine.delete(id);
    this.questions = items.map((q, position) => questionFromRow({ id: q.id, position, ...rowFromQuestion(q) }));
    this.changed();
    this.version_ = null;
    return removed;
  }

  // ------------------------------------------------------- participants, answers

  ensureParticipant(id, preview) {
    if (this.people.has(id)) return;
    const createdAt = now();
    this.sql.exec(
      "INSERT INTO hq_participants (id, created_at, is_preview) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING",
      id,
      createdAt,
      preview ? 1 : 0,
    );
    this.people.set(id, { created_at: createdAt, is_preview: Boolean(preview) });
    this.changed();
  }

  answersFor(id) {
    return Object.fromEntries(this.answers.get(id) || []);
  }

  setAnswer(id, questionId, answer, preview) {
    this.ensureParticipant(id, preview);
    let mine = this.answers.get(id);
    if (answer === null) {
      if (!mine || !mine.has(questionId)) return;
      this.sql.exec("DELETE FROM hq_answers WHERE participant_id = ? AND question_id = ?", id, questionId);
      mine.delete(questionId);
    } else {
      if (mine && mine.get(questionId) === answer) return; // the same answer again: nothing to write
      this.sql.exec(
        `INSERT INTO hq_answers (participant_id, question_id, answer, answered_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (participant_id, question_id) DO UPDATE SET answer = excluded.answer, answered_at = excluded.answered_at`,
        id,
        questionId,
        answer,
        now(),
      );
      if (!mine) this.answers.set(id, (mine = new Map()));
      mine.set(questionId, answer);
    }
    this.changed();
  }

  clearResponses() {
    this.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM hq_answers");
      this.sql.exec("DELETE FROM hq_participants");
    });
    this.answers.clear();
    this.people.clear();
    this.changed();
  }

  /** One student starting over: their answers go, and they stay counted as having opened the link. */
  clearAnswersFor(id) {
    const mine = this.answers.get(id);
    const count = mine ? mine.size : 0;
    if (count) {
      this.sql.exec("DELETE FROM hq_answers WHERE participant_id = ?", id);
      this.answers.delete(id);
      this.changed();
    }
    return count;
  }

  /** Everything the instructor's pages show. Preview answers are left out. */
  results() {
    if (this.results_) return this.results_;
    const questions = this.questions;
    const visible = questions.filter((q) => !q.hidden).map((q) => q.id);
    const visibleSet = new Set(visible);
    const counts = {};
    for (const q of questions) counts[q.id] = { yes: 0, no: 0 };

    const grid = [];
    let number = 0;
    let started = 0;
    let completed = 0;
    for (const [id, person] of this.people) {
      if (person.is_preview) continue;
      number += 1;
      const answers = {};
      let answered = 0;
      for (const [questionId, answer] of this.answers.get(id) || []) {
        if (counts[questionId] && (answer === "yes" || answer === "no")) counts[questionId][answer] += 1;
        if (visibleSet.has(questionId)) {
          answers[questionId] = answer;
          answered += 1;
        }
      }
      if (!answered) continue;
      started += 1;
      if (visible.length && answered === visible.length) completed += 1;
      grid.push({ n: number, joined: person.created_at, answers });
    }
    this.results_ = { questions, counts, grid, stats: { opened: number, started, completed } };
    return this.results_;
  }
}
