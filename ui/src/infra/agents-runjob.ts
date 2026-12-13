import { actionLine } from "../domain/agents-approval";
import type { AgentAction } from "./agents-core";
import { type ExecCtx, runOne } from "./agents-runners";

// Sequential action runner for executeJob — iterates plan.actions,
// streams per-step logs, enforces dry-run/budget/cancel between steps.

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PAUSE_POLL_MS = 400;

/// Wait out an in-run pause (JobState.paused via ctx.paused). Checked
/// between steps only — a running action always finishes first.
async function waitPaused(ctx: ExecCtx) {
	if (!ctx.paused?.()) return;
	ctx.log("⏸ paused — press Resume to continue");
	while (ctx.paused?.() && !ctx.cancelled()) await sleep(PAUSE_POLL_MS);
	if (ctx.cancelled()) throw new Error("cancelled");
	ctx.log("▶ resumed");
}

export async function runJob(
	ctx: ExecCtx,
	actions: AgentAction[],
	wsi: { w: string; s: string; i: string },
	from = 0,
): Promise<string[]> {
	const artifacts: string[] = [];
	for (let idx = from; idx < actions.length; idx++) {
		if (ctx.cancelled()) throw new Error("cancelled");
		await waitPaused(ctx);
		const a = actions[idx];
		ctx.log(`[${idx + 1}/${actions.length}] ${actionLine(a)}`);
		try {
			if (ctx.dryRun) {
				ctx.log(`  dry-run — skipped ${actionLine(a)}`);
			} else {
				await runOne(ctx, a, artifacts, wsi);
			}
		} catch (e) {
			throw new Error(`[${idx + 1}] ${actionLine(a)}: ${msg(e)}`);
		}
		ctx.progress(idx + 1, actions.length);
		if (ctx.budgetTokens > 0) {
			const spent = ctx.spentTokens();
			if (spent > ctx.budgetTokens)
				throw new Error(
					`token budget exceeded (~${spent} > ${ctx.budgetTokens})`,
				);
			// 80% warn — once per run, before the hard cap trips.
			if (!ctx.budgetWarned && spent >= ctx.budgetTokens * 0.8) {
				ctx.budgetWarned = true;
				ctx.log(`⚠ token budget 80% — ~${spent}/${ctx.budgetTokens}`);
				ctx.onBudgetWarn?.(spent);
			}
		}
	}
	return artifacts;
}
