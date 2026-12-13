import { muxList, muxRead, muxWrite } from "../../../../../packages/app-sdk/src/infra/mux";
import { notifyInfo } from "../../../../../packages/app-sdk/src/infra/notify";
import { spaceItems } from "../../../../../packages/app-sdk/src/infra/space-items";
import type { Win } from "../../../../../packages/app-sdk/src/infra/win";
import type { AgentAction } from "./agents-core";
import {
	clip,
	type ExecCtx,
	runAi,
	runFs,
	runHttp,
	runMemory,
	runShell,
} from "../config/agents-runners-acts";
import { expandVars } from "../shared/agents-util";

export type { ExecCtx } from "../config/agents-runners-acts";

import { xDocWrite, xTaskCreate } from "./agents-xspace";

// ---------------------------------------------------------------------------
// Per-action runners for the job executor — dispatch (`runOne`) plus the
// `agent_run`/`term_*` handlers; shell/ai/http/fs/memory handlers and
// ExecCtx live in agents-runners-acts.ts. Every string field passes
// through `${VAR}` expansion first (agents-util.expandVars).
// ---------------------------------------------------------------------------

/// `${VAR}` expansion over every string field of an action — one shallow
/// pass so each runner sees the expanded values (meta.env first, then
/// process.env).
function expandAction(ctx: ExecCtx, a: AgentAction): AgentAction {
	const o = { ...a } as Record<string, unknown>;
	for (const k of Object.keys(o)) {
		const v = o[k];
		if (typeof v === "string") o[k] = expandVars(v, ctx.env);
	}
	return o as AgentAction;
}

// --- agent_run ------------------------------------------------------------------

/// Hook installed by agents-triggers.ts — fires a sibling job by item id
/// (resolved from id or label here). Kept as a hook because triggers →
/// exec → runners would be an import cycle.
export type AgentRunHook = (
	win: Win,
	w: string,
	s: string,
	i: string,
	reason: string,
) => void;
let agentRunHook: AgentRunHook | null = null;
export const setAgentRunHook = (fn: AgentRunHook | null) => {
	agentRunHook = fn;
};

function runAgentRun(
	ctx: ExecCtx,
	a: Extract<AgentAction, { type: "agent_run" }>,
	w: string,
	s: string,
) {
	if (!agentRunHook) throw new Error("agent_run unavailable — engine offline");
	const ref = a.job.trim();
	if (!ref) throw new Error("agent_run needs a job id or label");
	const items = spaceItems(w, s)().items;
	const hit =
		items.find((x) => x.id === ref) ??
		items.find((x) => x.label.toLowerCase() === ref.toLowerCase());
	if (!hit) throw new Error(`no job matching "${ref}"`);
	agentRunHook(ctx.win, w, s, hit.id, "agent_run");
	ctx.log(`→ fired ${hit.label}`);
}

// --- term_* ---------------------------------------------------------------------

/// Resolve a mux session by id or exact name.
async function termSession(ctx: ExecCtx, ref: string) {
	const sessions = await muxList(ctx.win);
	const hit =
		sessions.find((x) => x.id === ref || x.name === ref) ??
		sessions.find((x) => x.name.toLowerCase() === ref.toLowerCase());
	if (!hit) throw new Error(`no mux session "${ref}"`);
	return hit;
}

async function runTermRead(
	ctx: ExecCtx,
	a: Extract<AgentAction, { type: "term_read" }>,
) {
	const ses = await termSession(ctx, a.session);
	const r = await muxRead(ctx.win, ses.id, 0);
	const chunk = r?.chunk ?? "";
	ctx.log(
		`[${ses.name || ses.id}] ${ses.alive ? "" : "(exited) "}${clip(chunk)}`,
	);
}

async function runTermWrite(
	ctx: ExecCtx,
	a: Extract<AgentAction, { type: "term_write" }>,
) {
	const ses = await termSession(ctx, a.session);
	if (!ses.alive) throw new Error(`session "${a.session}" is not alive`);
	await muxWrite(ctx.win, ses.id, `${a.data}\n`);
	ctx.log(`→ ${ses.name || ses.id}: ${clip(a.data, 120)}`);
}

export async function runOne(
	ctx: ExecCtx,
	a: AgentAction,
	artifacts: string[],
	wsi: { w: string; s: string; i: string },
): Promise<void> {
	const x = expandAction(ctx, a);
	switch (x.type) {
		case "shell":
			return runShell(ctx, x);
		case "ai":
			return runAi(ctx, x, wsi.w, wsi.s, wsi.i);
		case "http":
			return runHttp(ctx, x);
		case "fs_read":
		case "fs_write":
		case "fs_list":
		case "fs_remove":
			return runFs(ctx, x, artifacts);
		case "memory_get":
		case "memory_set":
			return runMemory(ctx, x, wsi.w, wsi.s, wsi.i);
		case "notify":
			notifyInfo(x.title, x.body ?? "");
			ctx.log(`notified: ${x.title}`);
			return;
		case "agent_run":
			return runAgentRun(ctx, x, wsi.w, wsi.s);
		case "task_create":
			ctx.log(xTaskCreate(wsi.w, x.text, x.due ?? "", x.priority ?? ""));
			return;
		case "doc_write":
			ctx.log(xDocWrite(wsi.w, x.title ?? "", x.text));
			return;
		case "term_read":
			return runTermRead(ctx, x);
		case "term_write":
			return runTermWrite(ctx, x);
	}
}
