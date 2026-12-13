import { aiComplete } from "../../../../../packages/app-sdk/src/infra/ai";
import { fsList, fsRead, fsRemove, fsWrite } from "../../../../../packages/app-sdk/src/infra/fs";
import { netFetch } from "../../../../../packages/app-sdk/src/infra/net";
import {
	procKill,
	procList,
	procRead,
	procSpawn,
} from "../../../../../packages/app-sdk/src/infra/proc";
import type { Win } from "../../../../../packages/app-sdk/src/infra/win";
import {
	type AgentAction,
	memoryOf,
	metaOf,
	type Perms,
	setMemory,
} from "../infra/agents-core";
import { parseHeaders } from "../shared/agents-util";

// ---------------------------------------------------------------------------
// Per-action runners, part 1 — shell/ai/http/fs/memory handlers for the
// job executor. `term_*`/`agent_run` and the dispatch switch stay in
// agents-runners.ts; every string field arrives `${VAR}`-expanded.
// ---------------------------------------------------------------------------

export interface ExecCtx {
	/// Win bridge for the w.call routes.
	win: Win;
	perms: Perms;
	log: (line: string) => void;
	progress: (done: number, total: number) => void;
	cancelled: () => boolean;
	/// Exit codes of completed shell actions, in order — the `expect:
	/// exit` predicate reads the last one.
	exit: number[];
	/// True when the job's expect rule is `exit` — nonzero exits are then
	/// recorded, not thrown, so the outcome predicate judges them.
	exitIsVerdict: boolean;
	/// Real token budget (config.budgetTokens; 0 = off) — only `ai`
	/// actions consume tokens, counted from provider `usage` via
	/// `addTokens` and checked between actions via `spentTokens`.
	budgetTokens: number;
	/// config.dryRun — log actions without executing them.
	dryRun: boolean;
	/// Accumulate real usage tokens reported by the provider.
	addTokens: (n: number) => void;
	/// Live token total for the run so far (provider-reported).
	spentTokens: () => number;
	/// Per-plan env map (meta.env) — `${NAME}` expansion checks it before
	/// process.env (agents-util.expandVars).
	env?: Record<string, string>;
	/// `git status` snapshot for meta.gitContext — fetched lazily on the
	/// first `ai` action and cached on the ctx for the rest of the run.
	gitStatus?: string;
	/// Set once the run crosses 80% of budgetTokens — the warn fires a
	/// single log line + notify instead of every action.
	budgetWarned?: boolean;
	/// Called once when spend first crosses 80% of the budget (exec wires
	/// it to notifyInfo with the job name).
	onBudgetWarn?: (spent: number) => void;
	/// In-run pause — runJob waits between steps while true.
	paused?: () => boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const clip = (s: string, n = 1800) =>
	s.length > n ? `${s.slice(0, n)}…` : s;

const SHELL_TIMEOUT_MS = 120_000;
const PROC_POLL_MS = 400;
const GIT_TIMEOUT_MS = 8_000;

/// Best-effort `git status -sb` for meta.gitContext — one spawn per run,
/// cached on ctx.gitStatus ("" = git missing / not a repo / timed out).
async function gitStatus(ctx: ExecCtx): Promise<string> {
	if (ctx.gitStatus !== undefined) return ctx.gitStatus;
	let out = "";
	try {
		const id = await procSpawn(ctx.win, "git", ["status", "-sb"], "");
		const deadline = Date.now() + GIT_TIMEOUT_MS;
		const off = { out: 0, err: 0 };
		let exit: number | null = null;
		while (Date.now() < deadline) {
			const p = (await procList(ctx.win)).find((x) => x.id === id);
			for (const s of ["out", "err"] as const) {
				const r = await procRead(ctx.win, id, s, off[s]);
				if (r?.chunk) {
					off[s] =
						typeof r.next === "number" ? r.next : off[s] + r.chunk.length;
					out += r.chunk;
				}
			}
			if (p && !p.alive) {
				exit = p.exit ?? 0;
				break;
			}
			await sleep(PROC_POLL_MS);
		}
		if (exit === null) await procKill(ctx.win, id);
	} catch {
		out = "";
	}
	ctx.gitStatus = clip(out.trim(), 1200);
	return ctx.gitStatus;
}

export async function runShell(
	ctx: ExecCtx,
	a: Extract<AgentAction, { type: "shell" }>,
) {
	if (!ctx.perms.shell) throw new Error("shell permission not granted");
	const args = (a.args ?? "").split(/\s+/).filter(Boolean);
	const id = await procSpawn(ctx.win, a.cmd, args, a.cwd ?? "");
	ctx.log(`$ ${[a.cmd, ...args].join(" ")}`);
	const off = { out: 0, err: 0 };
	const deadline = Date.now() + SHELL_TIMEOUT_MS;
	let exit: number | null = null;
	while (Date.now() < deadline) {
		if (ctx.cancelled()) {
			await procKill(ctx.win, id);
			throw new Error("cancelled");
		}
		const p = (await procList(ctx.win)).find((x) => x.id === id);
		for (const s of ["out", "err"] as const) {
			const r = await procRead(ctx.win, id, s, off[s]);
			if (r?.chunk) {
				off[s] = typeof r.next === "number" ? r.next : off[s] + r.chunk.length;
				const t = r.chunk.trimEnd();
				if (t) ctx.log(t);
			}
		}
		if (p && !p.alive) {
			exit = p.exit ?? 0;
			break;
		}
		await sleep(PROC_POLL_MS);
	}
	if (exit === null) {
		await procKill(ctx.win, id);
		throw new Error(`timeout after ${SHELL_TIMEOUT_MS / 1000}s`);
	}
	ctx.exit.push(exit);
	if (exit !== 0 && !ctx.exitIsVerdict) throw new Error(`exit code ${exit}`);
	if (exit !== 0) ctx.log(`exit ${exit}`);
}

export async function runAi(
	ctx: ExecCtx,
	a: Extract<AgentAction, { type: "ai" }>,
	w: string,
	s: string,
	i: string,
) {
	if (!ctx.perms.net) throw new Error("network permission not granted");
	// Per-bot memory + persona ride into every ai action as system context —
	// the agent can read what earlier runs (or memory_set actions) stored,
	// and the job's persona shapes its voice.
	const meta = metaOf(w, s, i)();
	const mem = Object.entries(memoryOf(w, s, i)())
		.map(([k, v]) => `${k}=${v}`)
		.join("\n");
	const persona = meta.persona?.trim() ?? "";
	// meta.gitContext — inject a `git status -sb` snapshot so code agents
	// see branch/dirty state without a shell round-trip per prompt.
	const git = meta.gitContext ? await gitStatus(ctx) : "";
	const system = [
		persona,
		a.system,
		git ? `Git status:\n${git}` : "",
		mem ? `Memory:\n${mem}` : "",
	]
		.filter(Boolean)
		.join("\n\n");
	const messages = [
		...(system ? [{ role: "system", content: system }] : []),
		{ role: "user", content: a.prompt },
	];
	const r = await aiComplete(ctx.win, { messages });
	if (r.error) throw new Error(r.error);
	const used =
		(r.usage?.prompt_tokens ?? 0) + (r.usage?.completion_tokens ?? 0);
	if (used > 0) ctx.addTokens(used);
	ctx.log(
		clip(r.message?.content ?? "(empty reply)") +
			(used > 0 ? `  ·  ~${used} tok` : ""),
	);
}

export async function runHttp(
	ctx: ExecCtx,
	a: Extract<AgentAction, { type: "http" }>,
) {
	if (!ctx.perms.net) throw new Error("network permission not granted");
	const method = (a.method ?? "").trim().toUpperCase() || "GET";
	const headers = parseHeaders(a.headers ?? "");
	ctx.log(
		`${method} ${a.url}` +
			(a.body ? ` (${a.body.length}b body)` : "") +
			(Object.keys(headers).length
				? ` [${Object.keys(headers).join(", ")}]`
				: ""),
	);
	const r = await netFetch(ctx.win, a.url, 200_000, {
		method,
		body: a.body,
		headers: Object.keys(headers).length ? headers : undefined,
	});
	if (r.error) throw new Error(r.error);
	ctx.log(clip(r.text ?? "(empty body)"));
}

export async function runFs(
	ctx: ExecCtx,
	a: Extract<
		AgentAction,
		{ type: "fs_read" | "fs_write" | "fs_list" | "fs_remove" }
	>,
	artifacts: string[],
) {
	if (!ctx.perms.fs) throw new Error("filesystem permission not granted");
	if (a.type === "fs_read") {
		const r = await fsRead(ctx.win, a.path);
		ctx.log(clip(r.content ?? "(empty file)"));
	} else if (a.type === "fs_write") {
		const r = await fsWrite(ctx.win, a.path, a.content);
		artifacts.push(a.path);
		ctx.log(`wrote ${a.path} (${r.size ?? a.content.length} bytes)`);
	} else if (a.type === "fs_remove") {
		const r = await fsRemove(ctx.win, a.path, a.recursive ?? false);
		ctx.log(`removed ${r.removed ?? a.path}`);
	} else {
		const r = await fsList(ctx.win, a.path);
		const names = (r.entries ?? []).map((e) => (e.dir ? `${e.name}/` : e.name));
		ctx.log(names.slice(0, 60).join(", ") || "(empty dir)");
	}
}

export async function runMemory(
	ctx: ExecCtx,
	a: Extract<AgentAction, { type: "memory_get" | "memory_set" }>,
	w: string,
	s: string,
	i: string,
) {
	const mem = memoryOf(w, s, i)();
	if (a.type === "memory_get") {
		const v = mem[a.key];
		ctx.log(v === undefined ? `${a.key} = <unset>` : `${a.key} = ${v}`);
		return;
	}
	setMemory(w, s, i, { ...mem, [a.key]: a.value });
	ctx.log(`memory[${a.key}] = ${clip(a.value, 200)}`);
}
