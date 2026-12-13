import { signal } from "nsh";
import { aiComplete } from "../../../../../packages/app-sdk/src/infra/ai";
import { notifyInfo } from "../../../../../packages/app-sdk/src/infra/notify";
import { spaceItems } from "../../../../../packages/app-sdk/src/infra/space-items";
import type { Win } from "../../../../../packages/app-sdk/src/infra/win";
import { configOf, jobOf, memoryOf, planOf, setMemory } from "./agents-core";
import { executeJob } from "./agents-exec";
import { gatedActions, logLine } from "./agents-triggers";

// ---------------------------------------------------------------------------
// Multi-bot run — pick 2+ jobs and fire them together. Two honest modes:
//   parallel — every pick's plan runs at once (executeJob, trigger
//              "manual:multi"); each bot's JobState/log updates live, so
//              the feed shows per-bot status without any extra plumbing.
//   relay    — sequential hops (max MAX_HOPS): after a bot finishes, the
//              tail of its log is written into the NEXT bot's memory doc
//              under RELAY_KEY. That is a real channel — runAi merges the
//              memory doc into every `ai` action's system context and
//              `memory_get` can read it — not a pretend conversation.
// The shared prompt is seeded into each pick's memory under PROMPT_KEY
// for the same reason. Nothing extra is persisted: runs land in the
// normal `runs` audit and memory docs like any other run.
// ---------------------------------------------------------------------------

/// UI state — AgentsList's header toggle and AgentsApp's pane swap.
export const multiOpen = signal(false);

export const MAX_HOPS = 3;
export const PROMPT_KEY = "__multi_prompt";
export const RELAY_KEY = "__relay";
export const VOTE_KEY = "__vote";

export interface MultiPick {
	id: string;
	label: string;
}

/// Bots eligible for a multi run: non-empty plan, not already running,
/// and gated actions (shell/fs_write/fs_remove) only when the job's
/// `auto` flag is on — the same rule the Run button + approval modal
/// enforce for single runs, since there is no modal in a multi run.
export function runnablePicks(
	w: string,
	s: string,
	picks: MultiPick[],
): MultiPick[] {
	return picks.filter((p) => {
		const plan = planOf(w, s, p.id)();
		if (plan.actions.length === 0) return false;
		if (jobOf(w, s, p.id)().status === "running") return false;
		const cfg = configOf(w, s, p.id)();
		// gatedActions already excludes allowGlobs matches — same rule as
		// fireJob, so glob-approved plans can join a multi run.
		return gatedActions(cfg, plan.actions).length === 0 || cfg.auto;
	});
}

/// Stamp the shared prompt into every pick's memory doc so `ai`
/// actions see it as system context on their next run.
function seedPrompt(w: string, s: string, picks: MultiPick[], prompt: string) {
	const p = prompt.trim();
	if (!p) return;
	for (const pick of picks) {
		setMemory(w, s, pick.id, {
			...memoryOf(w, s, pick.id)(),
			[PROMPT_KEY]: p,
		});
	}
}

/// Fire the selected bots. `mode` is "parallel" or "relay"; relay awaits
/// each hop so the handoff lands before the next bot starts.
export async function runMulti(
	win: Win,
	w: string,
	s: string,
	picks: MultiPick[],
	mode: "parallel" | "relay",
	prompt: string,
): Promise<void> {
	const runs = runnablePicks(w, s, picks);
	if (runs.length === 0) return;
	// Skipped picks get an honest log line on their own job.
	for (const p of picks.filter((x) => !runs.includes(x))) {
		logLine(
			w,
			s,
			p.id,
			"multi run skipped — empty plan, already running, or gated actions need approval",
		);
	}
	seedPrompt(w, s, runs, prompt);
	if (mode === "parallel") {
		for (const p of runs) {
			void executeJob(win, w, s, p.id, p.label, "manual:multi");
		}
		return;
	}
	let handoff = "";
	for (const p of runs.slice(0, MAX_HOPS)) {
		if (handoff) {
			setMemory(w, s, p.id, {
				...memoryOf(w, s, p.id)(),
				[RELAY_KEY]: handoff,
			});
		}
		await executeJob(win, w, s, p.id, p.label, "manual:multi");
		const j = jobOf(w, s, p.id)();
		handoff = `Output from "${p.label}" (status: ${j.status}):\n${j.log
			.slice(-8)
			.join("\n")}`;
	}
}

// --- vote -----------------------------------------------------------------------

/// Multi-bot vote (best-effort): every pick runs its plan in parallel,
/// then each bot's log tail becomes a "ballot" and one ai.complete call
/// judges them. The verdict lands in the notify center, the first pick's
/// `__vote` memory key (readable by later `memory_get`/`ai` actions) and
/// a log line on every pick.
export async function runVote(
	win: Win,
	w: string,
	s: string,
	picks: MultiPick[],
	prompt: string,
): Promise<void> {
	const runs = runnablePicks(w, s, picks).slice(0, MAX_HOPS);
	if (runs.length === 0) return;
	seedPrompt(w, s, runs, prompt);
	await Promise.all(
		runs.map((p) => executeJob(win, w, s, p.id, p.label, "manual:vote")),
	);
	const ballots = runs.map((p) => {
		const j = jobOf(w, s, p.id)();
		return `### ${p.label} (status: ${j.status})\n${j.log.slice(-10).join("\n")}`;
	});
	const question = prompt.trim() || "Which ballot best answers the task?";
	const r = await aiComplete(win, {
		messages: [
			{
				role: "system",
				content:
					"You are a judge aggregating bot outputs. Pick the best ballot and reply with 'WINNER: <label>' plus a one-line reason. If they tie, say TIE.",
			},
			{
				role: "user",
				content: `Question: ${question}\n\n${ballots.join("\n\n")}`,
			},
		],
	});
	const answer = (r.message?.content ?? r.error ?? "(no answer)").slice(0, 400);
	setMemory(w, s, runs[0].id, {
		...memoryOf(w, s, runs[0].id)(),
		[VOTE_KEY]: answer,
	});
	for (const p of runs) logLine(w, s, p.id, `vote: ${answer.split("\n")[0]}`);
	notifyInfo("Multi-bot vote", answer.split("\n")[0] ?? answer);
}

/// Panel convenience — resolve ids to labeled picks in sidebar order.
export function picksOf(w: string, s: string, ids: string[]): MultiPick[] {
	const items = spaceItems(w, s)().items;
	return ids
		.map((id) => items.find((x) => x.id === id))
		.filter((x): x is MultiPick => !!x);
}
