// Live editing over plain HTTP: the server half of collab.py, kept in the room's memory.
//
// Every (group, assignment) pair has a document: a numbered list of edits. There is one
// operation, and it does both halves of the job at once: here is my edit, now give me
// everything I have not seen. A keystroke and a refresh are the same request.
//
//     POST /api/doc/3   {"since": 41, "update": "<base64>"}
//     ->                {"seq": 43, "updates": ["<base64>", ...]}
//
// The edits are opaque here. The browsers hold the document in Yjs, which merges two
// people typing in the same line at the same moment, so this end never decides who wins.
//
// Differences from collab.py, all because of hosting:
//   - Edit numbers only ever go up. In class, collapsing the log renumbered it from 1, and a
//     page that had not caught up could miss edits. Here a collapse replaces the edits it
//     covers and keeps the numbers of the rest.
//   - The room writes a changed document to SQLite, as one row, before it answers the
//     request that changed it (see room.js), so a restart loses no edit a page was told
//     about. When a document is read back from SQLite, numbering still resumes well past the
//     last saved edit, so no number is ever used twice, and a page that holds edits the
//     server does not have is asked to send its whole document again ("resend"). That can
//     only be a page left open from before rooms wrote every change at once: a failed write
//     is answered with an error and no edits, so no page hears of an edit that is not stored.
//   - Each document has a generation ("gen"). Handing out an assignment with "wipe their
//     answers" starts a new generation, and pages still holding the old one are told so.
//   - The size of one document's history, and of all of a room's, is capped.

export const MAX_UPDATE_BYTES = 200_000; // MAX_CODE_LEN in app.py: the largest single edit
export const DOC_MAX = 1_000_000; // base64 characters of history kept for one document
const VISITOR_MS = 12_000; // a page not heard from for this long no longer counts as "here"
const SEED_CLAIM_MS = 10_000; // a claim to put the starter in lapses if nothing arrives
const JUMP = 1_000_000; // how far numbering skips ahead when a document is read back from SQLite

const B64 = /^[A-Za-z0-9+/]*={0,2}$/;

export function validBase64(text) {
  return typeof text === "string" && text.length % 4 === 0 && B64.test(text);
}

function decodedLength(b64) {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return (b64.length / 4) * 3 - pad;
}

export class Doc {
  // row: { gen, seq, state } from the docstate table, or nothing for a new document.
  constructor(row = null) {
    this.gen = row ? row.gen : 1;
    this.entries = row ? JSON.parse(row.state).map(([i, u]) => ({ i, u })) : []; // sorted by i
    this.size = this.entries.reduce((n, e) => n + e.u.length, 0);
    if (row) {
      // Start numbering past anything a page could have been told before the room last
      // stopped, and remember the gap. Every change is written before its answer goes out,
      // so no page should hold a number in the gap; one that does holds edits the room no
      // longer has.
      this.lostLo = row.seq;
      this.lostHi = row.seq + JUMP - 1;
      this.seq = row.seq + JUMP;
    } else {
      this.lostLo = 0;
      this.lostHi = 0;
      this.seq = 0;
    }
    this.claim = null; // { me, at }: who was told to put the starter text in
    this.visitors = new Map(); // token -> last seen, for the headcount
    this.dirty = false;
    this.lastUsed = Date.now();
  }

  // The row the room writes to SQLite.
  state() {
    return JSON.stringify(this.entries.map((e) => [e.i, e.u]));
  }

  // A fresh, empty generation: the instructor wiped this answer.
  static wiped(gen) {
    const doc = new Doc();
    doc.gen = gen;
    return doc;
  }

  here() {
    return this.visitors.size;
  }

  // The one operation. `budget` is the most history this document may hold, given what the
  // rest of the room already holds. Returns [status, body].
  exchange(payload, budget, now = Date.now()) {
    this.lastUsed = now;
    if (payload.gen !== undefined && payload.gen !== null && payload.gen !== this.gen) {
      return [409, { ok: false, error: "This assignment was reset. Reload the page." }];
    }

    let since = Number.isInteger(payload.since) ? payload.since : 0;

    const raw = payload.update || "";
    if (raw) {
      if (!validBase64(raw)) return [400, { ok: false, error: "Bad update." }];
      if (decodedLength(raw) > MAX_UPDATE_BYTES) return [413, { ok: false, error: "Update too large." }];
    }

    const whole = payload.whole || "";
    if (whole) return this.collapse(whole, payload.since, budget);

    if (raw && this.size + raw.length > Math.min(DOC_MAX, budget)) {
      return [413, { ok: false, error: "This document's history is full.", full: true }];
    }

    let resend = false;
    if (since < 0) since = 0;
    if (since > this.seq) {
      // A page from before the room last stopped, ahead of what SQLite kept.
      resend = true;
      since = this.lostLo;
    } else if (since > this.lostLo && since <= this.lostHi) {
      resend = true;
    }

    // read before writing, so nobody is handed their own edit back
    const waiting = [];
    for (const e of this.entries) if (e.i > since) waiting.push(e.u);

    if (raw) this.append(raw);

    const token = typeof payload.me === "string" ? payload.me.slice(0, 64) : "";
    if (token) {
      this.visitors.set(token, now);
      for (const [t, seen] of this.visitors) if (now - seen > VISITOR_MS) this.visitors.delete(t);
    }

    const body = {
      ok: true,
      seq: this.seq,
      updates: waiting,
      here: this.here(),
      seed: payload.ask_seed ? this.claimSeed(token, now) : false,
      gen: this.gen,
    };
    if (resend) body.resend = true;
    return [200, body];
  }

  append(update) {
    this.seq += 1;
    this.entries.push({ i: this.seq, u: update });
    this.size += update.length;
    this.dirty = true;
  }

  // A page has sent its whole document. If it says which edits it has seen, those are
  // replaced by it; otherwise it is kept as one more edit, which loses nothing.
  collapse(whole, sinceRaw, budget) {
    if (!validBase64(whole)) return [400, { ok: false, error: "Bad snapshot." }];
    const c = Number.isInteger(sinceRaw) ? sinceRaw : null;
    const covers = c !== null && c >= 1 && c <= this.seq && !(c > this.lostLo && c <= this.lostHi);
    const kept = covers ? this.entries.filter((e) => e.i > c) : this.entries;
    const size = kept.reduce((n, e) => n + e.u.length, 0) + whole.length;
    if (size > this.size && size > Math.min(DOC_MAX, budget)) {
      return [413, { ok: false, error: "This document's history is full.", full: true }];
    }
    if (covers) {
      this.entries = [{ i: c, u: whole }, ...kept];
      this.size = size;
      this.dirty = true;
    } else {
      this.append(whole);
    }
    return [200, { ok: true, seq: this.seq, updates: [], here: 1, reset: true, gen: this.gen }];
  }

  // True for exactly one caller at a time: whoever should insert the starter text.
  // Everyone else waits for it to arrive. The same page may ask again (its answer may have
  // been lost), and a claim nobody acts on lapses, so a closed tab cannot stall the group.
  claimSeed(me, now) {
    if (this.entries.length) return false;
    if (this.claim && this.claim.me !== me && now - this.claim.at < SEED_CLAIM_MS) return false;
    this.claim = { me, at: now };
    return true;
  }
}
