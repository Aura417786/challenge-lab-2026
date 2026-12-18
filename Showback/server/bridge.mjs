/** Single-operator Sign-Speak v1 client. Each call advances at most one remote operation. */
import { randomUUID, createHash } from "node:crypto";
import { check, speak } from "../src/desk.mjs";
import { getClip as fetchClip, isMp4 } from "./media.mjs";

export const config = Object.freeze({
  slg: "slg.3.md",
  slr: "iris.5.glance",
  avatar: "default-female",
});
const origin = "https://api.sign-speak.com/v1";
const path = { slg: "/sign/generations", slr: "/sign/translations" };
const complete = new Set(["stopped", "blocked", "canceled", "complete"]);
const validId = (s) =>
  typeof s === "string" &&
  /^[a-zA-Z0-9._-]{1,120}$/.test(s) &&
  s !== "." &&
  s !== "..";
const tag = (s) => (validId(s) ? s : "unknown");
const safeValue = (v) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
const safeCode = (s) =>
  /^[a-z0-9_]{1,64}$/.test(s || "") ? String(s) : "service_error";
export function approved(body, id, modality) {
  return (
    body?.data?.some(
      (row) =>
        row.id === id &&
        (!modality || (row.modality === modality && row.status === "active")),
    ) ?? false
  );
}
export function normalizeSegments(data) {
  const clean = (s) =>
    typeof s === "string"
      ? s.replace(/[\u202a-\u202e\u2066-\u2069]/gu, "").trim()
      : "";
  if (!data.segments?.length) {
    const text = clean(data.text);
    if (!text || text.length > 2400)
      throw Error("Empty or unexpectedly long reading.");
    return [{ text, start: null, end: null }];
  }
  if (!Array.isArray(data.segments) || data.segments.length > 150)
    throw Error("Unsupported segments.");
  return data.segments.map((s) => {
    const start = safeValue(s.start),
      end = safeValue(s.end),
      text = clean(s.text);
    if (
      start === null ||
      end === null ||
      start >= end ||
      end > 180 ||
      !text ||
      text.length > 2400
    )
      throw Error("Check segment timing or text.");
    return { start, end, text };
  });
}
const retryInterval = (headers, now) => {
  const value = headers.get("retry-after");
  if (!value) return 0;
  const ms = Number.isFinite(Number(value))
    ? Number(value) * 1000
    : Date.parse(value) - now;
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
};
const mark = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
function summary(j, now) {
  return {
    state: j.state,
    stage: j.stage,
    code: j.code,
    waitMs: Math.max(0, j.next - now),
    trace: [...j.trace],
    segments: j.segments || null,
    duration: j.duration ?? null,
    attempts: j.retries,
    cancelRequested: j.stop,
  };
}
function block(j, code) {
  j.state = "blocked";
  j.code = code;
  j.next = 0;
}
export class Bridge {
  #key;
  #jobs = new Map();
  constructor({
    key,
    fetchApi = fetch,
    getClip = fetchClip,
    clock = Date.now,
  } = {}) {
    this.#key = key?.trim();
    this.fetchApi = fetchApi;
    this.getClip = getClip;
    this.clock = clock;
  }
  sweep() {
    for (const [k, j] of this.#jobs)
      if (!j.busy && this.clock() - j.updated > 30 * 60 * 1000)
        this.#jobs.delete(k);
  }
  async handle({ op, ref, facts, consent }) {
    this.sweep();
    if (op === "status") return { available: !!this.#key, config };
    if (!this.#key) throw Error("No API key configured on the local bridge.");
    if (typeof ref !== "string" || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(ref))
      throw Error("Check the session identifier.");
    let j = this.#jobs.get(ref);
    if (op === "start") {
      if (consent !== true) throw Error("Explicit consent required.");
      const text = speak(check(facts));
      if (j && j.text !== text)
        throw Error("Start a new revision for changed details.");
      if (!j) {
        if (this.#jobs.size >= 4)
          throw Error(
            "Four sessions are in memory. Forget a finished job or wait for expiry.",
          );
        j = {
          state: "working",
          stage: "models",
          text,
          trace: [],
          ids: {},
          keys: { slg: randomUUID(), slr: randomUUID() },
          updated: this.clock(),
          next: 0,
          code: "",
          retries: 0,
          stop: false,
        };
        this.#jobs.set(ref, j);
      }
      return summary(j, this.clock());
    }
    if (!j)
      throw Error(
        "Unknown or expired session. Check the provider dashboard before creating another job.",
      );
    if (j.busy) return j.busy;
    j.updated = this.clock();
    if (op === "forget") {
      this.#jobs.delete(ref);
      return { state: "forgotten" };
    }
    if (op === "media" && j.clip && j.state === "complete") return j.clip;
    if (!["step", "cancel", "peek"].includes(op))
      throw Error("Operation unavailable.");
    if (complete.has(j.state) || op === "peek") return summary(j, this.clock());
    if (op === "cancel") j.stop = true;
    if (j.next > this.clock()) return summary(j, this.clock());
    j.busy = this.advance(j)
      .then(() => summary(j, this.clock()))
      .finally(() => {
        j.busy = null;
        j.updated = this.clock();
      });
    return j.busy;
  }
  async advance(j) {
    const { stage } = j;
    const kind = stage.split("-")[0];
    const create = stage.endsWith("-submit"),
      poll = stage.endsWith("-read");
    const id = j.ids[kind];
    // Never issue a new create to cancel an uncertain request.
    if (j.stop && !poll) {
      j.state = "stopped";
      j.code =
        create && j.uncertain
          ? "submission_unknown_check_portal"
          : "no_active_job";
      return;
    }
    const cancel = j.stop && poll && !j.reconcile;
    const started = this.clock();
    j.next = 0;
    if (stage === "video") {
      let clip;
      try {
        clip = await this.getClip(j.link);
      } catch {
        j.retries++;
        if (j.retries > 2) {
          block(j, "video_unavailable");
          return;
        }
        j.next = this.clock() + 2500;
        j.stage = "slg-read";
        j.code = "renewing_link";
        return;
      }
      if (!isMp4(clip)) {
        block(j, "invalid_video");
        return;
      }
      j.clip = clip;
      j.link = null;
      j.trace.push({
        stage,
        elapsed: this.clock() - started,
        status: "downloaded",
        bytes: clip.length,
        sha256: createHash("sha256").update(clip).digest("hex"),
      });
      j.stage = "slr-submit";
      j.retries = 0;
      j.code = "";
      return;
    }
    const url =
      origin +
      (create
        ? path[kind]
        : poll
          ? path[kind] + "/" + id + (cancel ? "/cancel" : "")
          : "/" + stage);
    const headers = {
      Authorization: "Bearer " + this.#key,
      Accept: "application/json",
    };
    let body;
    if (create) {
      headers["Content-Type"] = "application/json";
      headers["Idempotency-Key"] = j.keys[kind];
      body = JSON.stringify(
        kind === "slg"
          ? {
              model: config.slg,
              avatar: config.avatar,
              input: { text: j.text },
            }
          : {
              model: config.slr,
              input: {
                data: j.clip.toString("base64"),
                mime_type: "video/mp4",
              },
              response_format: "json",
            },
      );
      j.uncertain = true;
    }
    let res, data;
    try {
      res = await this.fetchApi(url, {
        method: create || cancel ? "POST" : "GET",
        headers,
        body,
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
      data = await res.json().catch(() => null);
    } catch {
      res = null;
    }
    const status = res?.status || 0;
    const code = safeCode(data?.error?.code);
    const entry = {
      stage: cancel ? kind + "-cancel" : stage,
      elapsed: this.clock() - started,
      http: status,
    };
    const rid =
      res?.headers.get("request-id") ||
      res?.headers.get("x-request-id") ||
      data?.request_id;
    if (rid) entry.requestTag = mark(String(rid));
    j.trace.push(entry);
    if (!res?.ok) {
      if (cancel && status === 409) {
        j.reconcile = true;
        j.code = "checking_cancel";
        j.next = this.clock() + 1000;
        return;
      }
      entry.error = res ? code : "transport";
      if (
        !status ||
        (status === 429 && code === "rate_limited") ||
        [500, 502, 503, 504].includes(status)
      ) {
        j.retries++;
        const wait = Math.max(
          res ? retryInterval(res.headers, this.clock()) : 0,
          1000 * 2 ** Math.min(5, j.retries - 1),
        );
        if (j.retries > 4) {
          block(j, "retry_limit_check_portal");
          return;
        }
        j.next = this.clock() + wait;
        j.code = "retry_pending";
        return;
      }
      block(j, code);
      return;
    }
    j.code = "";
    if (!data) {
      block(j, "unreadable_response");
      return;
    }
    if (stage === "models") {
      if (
        !approved(data, config.slg, "slg") ||
        !approved(data, config.slr, "slr")
      ) {
        block(j, "models_unavailable");
        return;
      }
      j.stage = "avatars";
      j.retries = 0;
      return;
    }
    if (stage === "avatars") {
      if (!approved(data, config.avatar)) {
        block(j, "avatar_unavailable");
        return;
      }
      j.stage = "slg-submit";
      j.retries = 0;
      return;
    }
    if (!validId(data.id) || (id && data.id !== id)) {
      block(j, "check_remote_job");
      return;
    }
    j.uncertain = false;
    j.ids[kind] = data.id;
    if (!(stage === "slg-read" && j.link)) j.retries = 0;
    if (
      !["queued", "in_progress", "completed", "failed", "canceled"].includes(
        data.status,
      )
    ) {
      block(j, "unknown_status");
      return;
    }
    Object.assign(entry, {
      jobTag: mark(data.id),
      model: tag(data.model),
      status: data.status,
      seconds: safeValue(data.usage?.input_seconds),
    });
    if (data.status === "canceled") {
      j.state = "canceled";
      return;
    }
    if (data.status === "failed") {
      block(j, code);
      return;
    }
    if (data.status !== "completed") {
      j.stage = kind + "-read";
      j.next =
        this.clock() +
        Math.max(
          retryInterval(res.headers, this.clock()),
          Math.min(7000, 1000 + Math.max(0, j.trace.length - 5) * 350),
        );
      if (cancel) j.reconcile = true;
      return;
    }
    if (j.stop) {
      j.state = "stopped";
      j.code = "finished_before_cancel";
      return;
    }
    if (kind === "slg") {
      const output = data.output;
      if (
        !output?.url ||
        (output.mime_type && output.mime_type !== "video/mp4") ||
        output.duration_sec > 180
      ) {
        block(j, "invalid_media_metadata");
        return;
      }
      j.duration = safeValue(output.duration_sec);
      j.link = output.url;
      j.stage = "video";
    } else {
      try {
        j.segments = normalizeSegments(data);
      } catch {
        block(j, "check_translation");
        return;
      }
      j.state = "complete";
      j.stage = "done";
    }
  }
}
