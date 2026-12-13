import { notifyInfo } from "../../../../../packages/app-sdk/src/infra/notify";
import { spaceItems } from "../../../../../packages/app-sdk/src/infra/space-items";
import type { Win } from "../../../../../packages/app-sdk/src/infra/win";
import {
	type AgentAction,
	configOf,
	type JobConfig,
	jobOf,
	metaOf,
	parallelCap,
	planOf,
	runningCount,
	setConfig,
	setJob,
} from "./agents-core";
import { executeJob, needsApproval, permsFor } from "./agents-exec";
import { setAgentRunHook } from "./agents-runners";
import { autoAllowed } from "../shared/agents-util";

// ---------------------------------------------------------------------------
// Trigger firing — the guarded entry points the engine (agents-engine.ts)
// and the UI (Fire now / list ▶ / Test) share. `fireJob` applies the Run
// button's guards — not running, plan non-empty, parallel cap, perms,
// approval rule — plus `config.paused` for automatic reasons. Reasons
// starting with "manual" bypass pause and the MIN_GAP rate limit.
// `testFire` is the dry-run: same guards, logged, nothing executed.
// ---------------------------------------------------------------------------

/// Minimum gap between trigger fires of the same job — keeps a chatty
/// watch dir or a fast interval from stacking runs.
export const MIN_GAP_MS = 15_000;

const labelOf = (w: string, s: string, i: string) =>
	spaceItems(w, s)().items.find((x) => x.id === i)?.label ?? "job";

/// Gated actions not covered by `config.allowGlobs` — the approval rule
/// shared by fireJob, testFire and the Run button's modal decision.
export const gatedActions = (cfg: JobConfig, actions: AgentAction[]) =>
	actions.filter((a) => needsApproval(a) && !autoAllowed(cfg, a));

// agent_run actions resolve their target here — runners can't import
// fireJob (triggers → exec → runners would cycle), so they call back
// through this hook. Installed at module load; fireJob is hoisted.
setAgentRunHook((win, w, s, i, reason) => fireJob(win, w, s, i, reason));

export function logLine(winId: string, s: string, i: string, line: string) {
	const j = jobOf(winId, s, i)();
	setJob(winId, s, i, {
		...j,
		log: [
			...j.log.slice(-80),
			`${new Date().toTimeString().slice(0, 8)} ${line}`,
		],
	});
}

/// Fire a job from a trigger/chain. See the header for the guard list.
export function fireJob(
	win: Win,
	w: string,
	s: string,
	i: string,
	reason: string,
): void {
	const job = jobOf(w, s, i)();
	const cfg = configOf(w, s, i)();
	const plan = planOf(w, s, i)();
	if (job.status === "running") return;
	if (plan.actions.length === 0) return;
	const manual = reason.startsWith("manual");
	if (!manual && cfg.paused) {
		// Log once — a chatty watch dir would otherwise spam the log.
		const last = job.log[job.log.length - 1] ?? "";
		if (!last.includes("paused"))
			logLine(w, s, i, `trigger "${reason}" paused — resume it below`);
		return;
	}
	if (!manual && Date.now() - cfg.lastFired < MIN_GAP_MS) return;
	const meta = metaOf(w, s, i)();
	const cap = parallelCap(meta);
	if (runningCount() >= cap) {
		logLine(w, s, i, `trigger "${reason}" skipped — parallel limit (${cap})`);
		return;
	}
	const missing = [...new Set(plan.actions.flatMap(permsFor))].filter(
		(p) => !meta.perms[p],
	);
	if (missing.length > 0) {
		logLine(
			w,
			s,
			i,
			`trigger "${reason}" skipped — missing ${missing.join(", ")} permission(s)`,
		);
		notifyInfo(
			`${labelOf(w, s, i)} trigger skipped`,
			`missing ${missing.join(", ")} permission`,
		);
		return;
	}
	const gated = gatedActions(cfg, plan.actions).length > 0;
	if (gated && !cfg.auto && !cfg.dryRun) {
		logLine(
			w,
			s,
			i,
			`trigger "${reason}" needs approval — open the job and press Run`,
		);
		notifyInfo(
			`${labelOf(w, s, i)} needs approval`,
			"trigger fired but plan has gated actions",
		);
		return;
	}
	setConfig(w, s, i, { ...cfg, lastFired: Date.now() });
	void executeJob(win, w, s, i, labelOf(w, s, i), reason);
}

/// Dry-run a trigger fire: walks the same guards as `fireJob` and logs
/// the verdict — never executes actions, never touches `lastFired`,
/// writes no audit record (it isn't a run).
export function testFire(w: string, s: string, i: string) {
	const job = jobOf(w, s, i)();
	const cfg = configOf(w, s, i)();
	const plan = planOf(w, s, i)();
	const hard: string[] = [];
	const soft: string[] = [];
	if (job.status === "running") hard.push("already running");
	if (plan.actions.length === 0) hard.push("plan has no actions");
	if (cfg.paused) soft.push("paused (auto triggers skip; manual still works)");
	if (Date.now() - cfg.lastFired < MIN_GAP_MS)
		soft.push(`rate-limited (<${MIN_GAP_MS / 1000}s since last fire)`);
	const cap = parallelCap(metaOf(w, s, i)());
	if (runningCount() >= cap) hard.push(`parallel limit (${cap} running)`);
	const meta = metaOf(w, s, i)();
	const missing = [...new Set(plan.actions.flatMap(permsFor))].filter(
		(p) => !meta.perms[p],
	);
	if (missing.length > 0)
		hard.push(`missing ${missing.join(", ")} permission(s)`);
	const gated = gatedActions(cfg, plan.actions).length > 0;
	if (gated && !cfg.auto && !cfg.dryRun)
		hard.push("gated actions need approval (auto off)");
	const verdict = hard.length
		? `blocked: ${hard.join("; ")}`
		: soft.length
			? `ready — note: ${soft.join("; ")}`
			: "would fire now";
	logLine(
		w,
		s,
		i,
		`test fire [${cfg.mode}]: ${verdict} — ${plan.actions.length} action(s)`,
	);
}
