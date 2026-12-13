// ---------------------------------------------------------------------------
// Agents space — shared record types + appData defaults. Split out of
// agents-core.tsx (which re-exports them) to keep both files under the
// 250-line cap. Records live in the prefs blob via `appData`; nothing
// here has side effects.
// ---------------------------------------------------------------------------

export type JobStatus = "idle" | "running" | "done" | "warn" | "error";

export interface JobState {
	status: JobStatus;
	step: number;
	log: string[];
	artifacts: string[];
	/// Outcome-predicate verdict from the last run (set only with `expect`).
	verdict?: string;
	/// Real prompt+completion tokens reported by the provider on the last
	/// run (ai actions only); absent until a run finishes.
	tokens?: number;
	/// In-run pause flag — runJob waits between steps while set; the
	/// detail header's Pause/Resume button toggles it. Cleared when the
	/// run reaches a terminal state (executeJob writes it false).
	paused?: boolean;
}

export interface Perms {
	fs: boolean;
	net: boolean;
	shell: boolean;
}

export interface JobMeta {
	perms: Perms;
	interval: number;
	autoRun: boolean;
	/// Sidebar grouping label ("" = ungrouped) — AgentsList clusters on it.
	folder?: string;
	/// Comma-separated tags matched by the list search box ("" = none).
	tags?: string;
	/// Per-job system prompt merged into every `ai` action's system context.
	persona?: string;
	/// Avatar glyph shown in the list row ("" = default ◈).
	avatar?: string;
	/// Agent identity contact — shown on the chat header; `site` opens
	/// in a browser tab, `email` is display-only (no mailto in-app).
	email?: string;
	site?: string;
	/// Queue priority — higher sorts first in AgentsQueue (0 = normal).
	prio?: number;
	/// Per-plan concurrency override: when >0 this job's fire check uses
	/// it instead of the global MAX_PARALLEL cap (agents-triggers.ts).
	maxParallel?: number;
	/// Per-plan env vars — `${NAME}` expansion checks this map before
	/// process.env (agents-util.expandVars). Stored plaintext in prefs.
	env?: Record<string, string>;
	/// Inject `git status` into every `ai` action's system context.
	gitContext?: boolean;
}

export interface JobTemplate {
	id: string;
	name: string;
	perms: Perms;
	interval: number;
	/// Optional full-plan snapshot — "Use" restores actions + trigger
	/// knobs when present (older templates only carry perms/interval).
	plan?: JobPlan;
	config?: Partial<JobConfig>;
}

// --- real executor plan ----------------------------------------------------
// A job's plan is the ordered action list the executor runs. `shell` goes
// through proc.*, `ai` through ai.complete, `fs_*` through fs.*, `http`
// through net.fetch, `notify` through the notification center,
// `memory_*` through the job's memory doc. Actions needing approval:
// shell + fs_write + fs_remove; `config.auto`/`allowGlobs` bypass the
// modal for unattended runs (see agents-exec.ts).

export type AgentAction =
	| { type: "shell"; cmd: string; args?: string; cwd?: string }
	| { type: "ai"; prompt: string; system?: string }
	| {
			type: "http";
			url: string;
			/// HTTP method (default GET), optional body, `Name: value` header
			/// lines (one per line or "; "-separated).
			method?: string;
			body?: string;
			headers?: string;
	  }
	| { type: "fs_read" | "fs_list"; path: string }
	| { type: "fs_write"; path: string; content: string }
	| { type: "fs_remove"; path: string; recursive?: boolean }
	| { type: "memory_get"; key: string }
	| { type: "memory_set"; key: string; value: string }
	| { type: "notify"; title: string; body?: string }
	/// Fire another job in this space by item id or label.
	| { type: "agent_run"; job: string }
	/// Cross-space writes — best-effort appData hand-offs (agents-xspace.ts).
	| { type: "task_create"; text: string; due?: string; priority?: string }
	| { type: "doc_write"; title?: string; text: string }
	/// mux PTY sessions by id or name — read tail / write stdin.
	| { type: "term_read"; session: string }
	| { type: "term_write"; session: string; data: string };

/// One plan-version snapshot (agents-versions.tsx) — a named point-in-
/// time copy of the action list, newest first, capped at VERSIONS_CAP.
export interface PlanVersion {
	ts: number;
	actions: AgentAction[];
}

export const VERSIONS_CAP = 12;

export interface JobPlan {
	actions: AgentAction[];
	/// Save-point history — PlanEditor snapshots before risky edits and
	/// offers restore; absent on plans saved before versioning.
	versions?: PlanVersion[];
}

// --- job config (P2) ---------------------------------------------------------
// One flat record holds everything the trigger engine + executor need:
// how the job fires, how it retries, what outcome it expects and whether
// gated actions may run unattended. `lastFired` is the scheduler's
// persisted cursor (epoch ms; 0 = never fired → first tick only arms it).

export type TriggerMode =
	| "manual"
	| "schedule"
	| "watch"
	| "on_done"
	| "webhook";
export type ExpectKind = "none" | "contains" | "regex" | "exit";

export interface JobConfig {
	mode: TriggerMode;
	/// schedule: fire every N minutes (0 = off; use dailyAt instead).
	everyMin: number;
	/// schedule: fire once daily at "HH:MM" (24h, local).
	dailyAt: string;
	/// watch: directory/file path to fs.watch; empty disables.
	watchPath: string;
	/// watch: glob-lite pattern on the event's file part (`*`/`?`; empty = any).
	watchPattern: string;
	/// watch: regex tested against the changed file's content before firing
	/// (empty = fire on any matching path event).
	watchGrep: string;
	/// on_done: item id of the job that must finish first.
	after: string;
	/// webhook: URL polled for content changes (agents-webhook.ts — this
	/// runtime has no inbound HTTP server, so "webhook" is a poller).
	webhookUrl?: string;
	/// auto-approve gated actions for trigger/chain runs (and the Run
	/// button skips the modal too).
	auto: boolean;
	/// Pause auto triggers (schedule/watch/on_done/webhook) — manual Run
	/// and "Fire now" still work.
	paused: boolean;
	lastFired: number;
	/// retry: max extra attempts after the first (0 = no retry).
	retryMax: number;
	/// retry: base backoff seconds — attempt n waits base * 2^(n-1).
	retryBackoffSec: number;
	expectKind: ExpectKind;
	/// contains → substring; regex → RegExp source; exit → exit code as text.
	expectValue: string;
	/// Raw 5-field cron expression — informational; the schedule row parses
	/// it into everyMin/dailyAt on commit (parseCron in agents-util).
	cron: string;
	/// Log every action without executing anything (dry-run mode).
	dryRun: boolean;
	/// Comma-separated globs auto-approving gated actions whose path/cmd
	/// matches (e.g. `scripts/*`, `git *`) — lets unattended runs through
	/// without flipping the whole-plan `auto` flag.
	allowGlobs: string;
	/// Rough token cap per run (provider-reported `ai` usage); 0 = off.
	/// Exceeding it fails the run with a budget error; 80% warns once.
	budgetTokens: number;
}

// --- audit + memory + skills -------------------------------------------------

export interface RunRec {
	ts: number;
	trigger: string;
	status: JobStatus;
	durationMs: number;
	summary: string;
	actions?: string[];
	logTail?: string[]; // P3 detail; absent on old records
	/// fs_write paths produced by the run — the artifact browser's
	/// history (JobArtifacts shows the live JobState list; this keeps
	/// them in the audit after the next run resets job state).
	artifacts?: string[];
	/// Provider-reported prompt+completion tokens for the run (ai actions);
	/// absent on pre-token records — the sparkline skips those.
	tokens?: number;
	/// Expected-vs-actual for the run detail: the expect rule as written
	/// and the verdict text it produced (absent on pre-P4 records).
	expect?: string;
	actual?: string;
}

export interface SkillPack {
	id: string;
	name: string;
	actions: AgentAction[];
}

export const PLAN_DEFAULT: JobPlan = { actions: [] };
export const CONFIG_DEFAULT: JobConfig = {
	mode: "manual",
	everyMin: 0,
	dailyAt: "",
	watchPath: "",
	watchPattern: "",
	watchGrep: "",
	after: "",
	auto: false,
	paused: false,
	lastFired: 0,
	retryMax: 0,
	retryBackoffSec: 5,
	expectKind: "none",
	expectValue: "",
	cron: "",
	dryRun: false,
	allowGlobs: "",
	budgetTokens: 0,
};
export const MEM_DEFAULT: Record<string, string> = {};
export const RUNS_DEFAULT: RunRec[] = [];
