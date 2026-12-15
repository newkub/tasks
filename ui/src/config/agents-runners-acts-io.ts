import {
	fsList,
	fsRead,
	fsRemove,
	fsWrite,
} from "../../../../../packages/app-sdk/src/infra/fs";
import { netFetch } from "../../../../../packages/app-sdk/src/infra/net";
import type { AgentAction } from "../infra/agents-core";
import { memoryOf, setMemory } from "../infra/agents-core";
import { parseHeaders } from "../shared/agents-util";
import { clip, type ExecCtx } from "./agents-runners-acts";

// ---------------------------------------------------------------------------
// Per-action runners, part 2 — http/fs/memory handlers for the job executor.
// `shell`/`ai`, `term_*`/`agent_run` and the dispatch switch stay in
// agents-runners.ts / agents-runners-acts.ts; every string field arrives
// `${VAR}`-expanded.
// ---------------------------------------------------------------------------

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
