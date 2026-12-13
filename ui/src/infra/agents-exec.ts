import {
	notifyError,
	notifyInfo,
	notifySuccess,
} from "../../../../../packages/app-sdk/src/infra/notify";
import type { Win } from "../../../../../packages/app-sdk/src/infra/win";
import { actionLine } from "../domain/agents-approval";
import {
	appendRun,
	configOf,
	type JobStatus,
	jobKey,
	jobOf,
	metaOf,
	planOf,
	runsOf,
	setConfig,
	setJob,
	stamp,
	trackJob,
	untrackJob,
} from "./agents-core";
import { runJob } from "./agents-runjob";
import { verdictOf } from "../domain/agents-verdict";
import { agentHref } from "./agents-xspace";

// ---------------------------------------------------------------------------
// Job executor — runs a job's `plan.actions` sequentially over the infra
// routes (runners live in agents-runners.ts). Owns the JobState lifecycle
// (running→done/warn/error), config-driven retry with exponential
// backoff, the `expect` outcome predicate, the append-only runs audit and
// the on_done chain hook (agents-triggers.ts registers the callback).
// ---------------------------------------------------------------------------

export {
	approvalSummary,
	needsApproval,
	permsFor,
} from "../domain/agents-approval";
export type { ExecCtx } from "./agents-runners";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

// --- completion hook (on_done chains) ----------------------------------------

export type JobEndHook = (
	win: Win,
	w: string,
	s: string,
	i: string,
	status: JobStatus,
) => void;
let onJobEnd: JobEndHook | null = null;
/// agents-triggers.ts installs this once so finished jobs can fire the
/// jobs whose `config.after` points at them.
export const setJobEndHook = (fn: JobEndHook | null) => {
	onJobEnd = fn;
};

/// Top-level entry — owns the JobState lifecycle, the config-driven
/// retry loop (exponential backoff, attempts logged), the expect verdict
/// (done vs warn) and the runs audit record.
export async function executeJob(
	win: Win,
	w: string,
	s: string,
	i: string,
	name: string,
	trigger = "manual",
	fromStep = 0,
): Promise<void> {
	const plan = planOf(w, s, i)();
	if (plan.actions.length === 0) return;
	const from = Math.min(Math.max(0, fromStep), plan.actions.length - 1);
	const meta = metaOf(w, s, i)();
	const cfg = configOf(w, s, i)();
	const key = jobKey(w, s, i);
	trackJob(key);
	// A manual run of a triggered job still advances the schedule cursor
	// so the next scheduled fire waits a full interval, not "immediately".
	if (cfg.mode !== "manual")
		setConfig(w, s, i, { ...cfg, lastFired: Date.now() });
	const started = Date.now();
	const outLines: string[] = [];
	const push = (line: string) => {
		outLines.push(line);
		const j = jobOf(w, s, i)();
		setJob(w, s, i, { ...j, log: [...j.log.slice(-80), `${stamp()} ${line}`] });
	};
	const progress = (done: number) => {
		const j = jobOf(w, s, i)();
		setJob(w, s, i, { ...j, step: done });
	};
	setJob(w, s, i, {
		status: "running",
		step: from,
		log: [
			`${stamp()} ▶ ${name} — ${plan.actions.length} action(s) via ${trigger}` +
				(from > 0 ? ` (resuming at step ${from + 1})` : ""),
		],
		artifacts: [],
		paused: false,
	});
	const maxAttempts = 1 + Math.max(0, cfg.retryMax);
	const baseMs = Math.max(0, cfg.retryBackoffSec) * 1000;
	const exits: number[] = [];
	const exitIsVerdict = cfg.expectKind === "exit";
	let artifacts: string[] = [];
	let failure = "";
	let doneCount = 0;
	let aiTokens = 0;
	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		try {
			artifacts = await runJob(
				{
					win,
					perms: meta.perms,
					log: push,
					progress: (d) => {
						doneCount = d;
						progress(d);
					},
					cancelled: () => jobOf(w, s, i)().status !== "running",
					exit: exits,
					exitIsVerdict,
					dryRun: cfg.dryRun,
					budgetTokens: cfg.budgetTokens,
					env: meta.env,
					onBudgetWarn: (spent) =>
						notifyInfo(
							`${name} budget 80%`,
							`~${spent}/${cfg.budgetTokens} tokens — run will fail at the cap`,
						),
					addTokens: (n) => {
						aiTokens += n;
					},
					spentTokens: () => aiTokens,
					paused: () => jobOf(w, s, i)().paused === true,
				},
				plan.actions,
				{ w, s, i },
				from,
			);
			failure = "";
			break;
		} catch (e) {
			failure = msg(e);
			if (attempt < maxAttempts) {
				const waitSec = baseMs > 0 ? (baseMs * 2 ** (attempt - 1)) / 1000 : 0;
				push(
					`attempt ${attempt}/${maxAttempts} failed: ${failure}` +
						(waitSec > 0 ? ` — retrying in ${waitSec}s` : " — retrying"),
				);
				if (waitSec > 0) await sleep(waitSec * 1000);
			}
		}
	}
	const durationMs = Date.now() - started;
	const audit = (status: JobStatus, summary: string, verdictText = "") =>
		appendRun(w, s, i, {
			ts: Date.now(),
			trigger,
			status,
			durationMs,
			summary,
			actions: plan.actions.map(actionLine),
			logTail: outLines.slice(-12),
			artifacts: artifacts.length ? [...artifacts] : undefined,
			expect:
				cfg.expectKind !== "none"
					? `${cfg.expectKind} ${cfg.expectValue}`.trim()
					: cfg.dryRun
						? "dry-run"
						: undefined,
			actual: verdictText || undefined,
		});
	if (failure) {
		const j = jobOf(w, s, i)();
		setJob(w, s, i, {
			...j,
			status: "error",
			log: [...j.log, `${stamp()} ✗ ${failure}`],
			tokens: aiTokens,
			paused: false,
		});
		untrackJob(key);
		audit("error", failure);
		notifyError(`${name} failed`, `${failure} · ${agentHref(w, s, i)}`);
		// Consecutive-error streak (audit is newest-first) → auto-pause.
		let streak = 0;
		for (const r of runsOf(w, s, i)()) {
			if (r.status !== "error") break;
			streak++;
		}
		const cur = configOf(w, s, i)();
		if (streak >= 3 && !cur.paused) {
			setConfig(w, s, i, { ...cur, paused: true });
			notifyInfo(
				`${name} auto-paused`,
				`${streak} consecutive errors — resume it in the trigger panel`,
			);
		}
		onJobEnd?.(win, w, s, i, "error");
		return;
	}
	const verdict = verdictOf(cfg, outLines.join("\n"), exits);
	const j = jobOf(w, s, i)();
	const status: JobStatus = verdict.ok ? "done" : "warn";
	setJob(w, s, i, {
		...j,
		status,
		step: plan.actions.length,
		artifacts: [...j.artifacts, ...artifacts],
		verdict: verdict.text || undefined,
		tokens: aiTokens,
		paused: false,
	});
	untrackJob(key);
	audit(status, verdict.text || `${plan.actions.length} actions`, verdict.text);
	if (status === "done") {
		push(`✓ ${verdict.text || "done"}`);
		notifySuccess(
			`${name} finished`,
			`${verdict.text || `${plan.actions.length} actions`} · ${agentHref(w, s, i)}`,
		);
	} else {
		push(`⚠ ${verdict.text}`);
		notifyInfo(
			`${name} finished with warnings`,
			`${verdict.text} · ${agentHref(w, s, i)}`,
		);
	}
	onJobEnd?.(win, w, s, i, status);
}
