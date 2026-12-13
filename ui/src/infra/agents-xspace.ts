import { Storage } from "nsh";
import { aiAppend } from "../../../../../packages/app-sdk/src/infra/ai";
import { appData, setAppData } from "../../../../../packages/app-sdk/src/infra/app-data";
import { notifyError, notifyInfo } from "../../../../../packages/app-sdk/src/infra/notify";
import { PREFS_KEY, setPref } from "../../../../../packages/app-sdk/src/infra/prefs";
import { setSpace } from "../../../../../packages/app-sdk/src/infra/space";
import {
	addSpaceItem,
	selectSpaceItem,
	spaceItems,
} from "../../../../../packages/app-sdk/src/infra/space-items";
import { winState } from "../../../../../packages/app-sdk/src/infra/win";
import { type RunRec, runsOf, setPlan } from "./agents-core";
import { csvCell } from "../shared/agents-util";

// ---------------------------------------------------------------------------
// Cross-space helpers — the `task_create`/`doc_write` actions write sibling
// apps' appData keys directly (best-effort: the target space's readers
// default missing keys, so a write to a never-opened item just sits in the
// prefs blob until that app mounts). Also hosts the space backup/restore,
// the audit CSV export and the notify deep-link (`agents://w/s/i`).
// ---------------------------------------------------------------------------

interface XTask {
	id: string;
	text: string;
	done: boolean;
	due?: string;
	priority?: string;
}

/// First item id in `space`, minting one when the space has none —
/// `addSpaceItem` only works for mounted spaces' item lists but the
/// spaceitems blob is shared, so this is safe for any space id.
function ensureItem(w: string, space: string, name: string): string | null {
	const st = spaceItems(w, space)();
	if (st.items.length > 0) return st.items[0].id;
	addSpaceItem(w, space, () => name);
	return spaceItems(w, space)().active;
}

/// `task_create` — append a Task-like row to the tasks space's first
/// list (`appdata:<win>:tasks:<item>:tasks`). Matches the shape
/// TasksApp reads (`tasks-types.ts` Task: id/text/done/due/priority).
export function xTaskCreate(
	w: string,
	text: string,
	due = "",
	priority = "",
): string {
	const id = ensureItem(w, "tasks", "Agent tasks");
	if (!id) return "no tasks space item";
	const tasks = appData<XTask[]>(w, "tasks", id, "tasks", [])();
	const t: XTask = {
		id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
		text,
		done: false,
		...(due ? { due } : {}),
		...(priority ? { priority } : {}),
	};
	setAppData(w, "tasks", id, "tasks", [...tasks, t]);
	return `task → tasks/${id}: ${text.slice(0, 60)}`;
}

/// `doc_write` — set/append markdown on the content (Docs) space's first
/// doc (`appdata:<win>:content:<item>:doc`). Appends with a `\n\n` separator
/// when the doc already has text; `title` only names a freshly minted doc.
export function xDocWrite(w: string, title: string, text: string): string {
	const st = spaceItems(w, "content")();
	let id: string | null = st.items[0]?.id ?? null;
	if (!id) {
		addSpaceItem(w, "content", () => title || "Agent note");
		id = spaceItems(w, "content")().active;
	}
	if (!id) return "no docs space item";
	const cur = appData<string>(w, "content", id, "doc", "")();
	const next = cur.trim() ? `${cur.replace(/\s+$/, "")}\n\n${text}` : text;
	setAppData(w, "content", id, "doc", next);
	setAppData(
		w,
		"content",
		id,
		"updated",
		new Date().toISOString().slice(0, 10),
	);
	return `doc → content/${id}`;
}

// --- handoff from chat ---------------------------------------------------------

/// Create an agents-space job seeded with a transcript/context brief —
/// the chat lane calls this (or mirrors tasks-agent.ts's pattern) to hand
/// a conversation to a job. Returns the new item id.
export function handoffToJob(
	w: string,
	label: string,
	context: string,
): string | null {
	addSpaceItem(w, "agents", () => label || "Chat handoff");
	const nid = spaceItems(w, "agents")().active;
	if (!nid) return null;
	setPlan(w, "agents", nid, {
		actions: [
			{
				type: "ai",
				prompt: `Context handoff:\n\n${context}\n\nContinue from here — produce the next concrete step.`,
			},
			{
				type: "notify",
				title: `${label || "job"} finished`,
				body: "handoff run complete",
			},
		],
	});
	notifyInfo("Handed to agent", label || "chat transcript");
	return nid;
}

// --- handoff to chat ---------------------------------------------------------

/// Agent → Chat: commit the job's latest run summary as a user message on
/// the window's active chat (ai.append — no endpoint call), then switch
/// the space to chat so the user can ask about it. Returns the status
/// line; failures (no chat / endpoint down) surface as a notify.
export async function handoffRunToChat(
	w: string,
	s: string,
	i: string,
	label: string,
): Promise<string> {
	const runs = runsOf(w, s, i)();
	const last = runs[0];
	const tail = last?.logTail?.length
		? last.logTail.slice(-10).join("\n")
		: `status ${last?.status ?? "never run"}`;
	const text = [
		`Agent run — "${label}" (${last ? new Date(last.ts).toLocaleString() : "no runs yet"})`,
		`trigger: ${last?.trigger ?? "-"} · ${last?.durationMs ?? 0}ms · ${last?.status ?? "-"}`,
		"",
		tail,
	].join("\n");
	try {
		await aiAppend(winState(w), "user", text.slice(0, 8000), 0);
		setSpace(w, "chat");
		notifyInfo("Run → Chat", `"${label}" summary appended to chat`);
		return "run summary → chat";
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		notifyError("Chat handoff failed", msg);
		return `handoff failed: ${msg}`;
	}
}

// --- backup / restore ------------------------------------------------------------

/// Every `appdata:<w>:<s>:*` key in the prefs blob for one space —
/// plans, configs, memory, runs, skills, meta all ride the same prefix.
export async function exportSpaceBackup(
	w: string,
	s: string,
): Promise<Record<string, unknown>> {
	const raw = await Storage.getItem(PREFS_KEY);
	const p = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
	const prefix = `appdata:${w}:${s}:`;
	const out: Record<string, unknown> = {};
	for (const k of Object.keys(p)) {
		if (k.startsWith(prefix)) out[k] = p[k];
	}
	return out;
}

/// Restore a backup blob — writes each `appdata:` key back through
/// `setPref` and refreshes any live signals by re-setting through
/// setAppData where the key parses (best-effort; unknown keys still
/// persist for next mount).
export async function importSpaceBackup(
	w: string,
	s: string,
	data: Record<string, unknown>,
): Promise<number> {
	const prefix = `appdata:${w}:${s}:`;
	let n = 0;
	for (const [k, v] of Object.entries(data)) {
		if (!k.startsWith(prefix)) continue;
		setPref(k, v);
		const rest = k.slice(prefix.length);
		const m = /^([^:]+):([^:]+):(.+)$/.exec(rest);
		if (m) {
			const [, item, field] = m;
			setAppData(w, s, item, field, v);
		}
		n++;
	}
	return n;
}

// --- audit CSV ---------------------------------------------------------------------

/// Runs audit → CSV (one row per RunRec, newest first as stored).
export function runsCsv(w: string, s: string, i: string): string {
	const head =
		"ts,trigger,status,duration_ms,summary,actions,artifacts,log_tail";
	const rows = runsOf(w, s, i)().map((r: RunRec) =>
		[
			new Date(r.ts).toISOString(),
			r.trigger,
			r.status,
			String(r.durationMs),
			r.summary,
			(r.actions ?? []).join(" | "),
			(r.artifacts ?? []).join(" | "),
			(r.logTail ?? []).join(" | "),
		]
			.map(csvCell)
			.join(","),
	);
	return [head, ...rows].join("\n");
}

// --- notify deep link ---------------------------------------------------------------

/// `agents://<win>/<space>/<item>` — stamped on agent notifications so a
/// click (panel wiring lives outside this lane) can deep-open the job.
export const agentHref = (w: string, s: string, i: string) =>
	`agents://${w}/${s}/${i}`;

/// Resolve an `agents://` href: switch the window to the agents space and
/// select the job's sidebar item. Returns false on a malformed href.
export function openAgentHref(winId: string, href: string): boolean {
	const m = /^agents:\/\/([^/]+)\/([^/]+)\/([^/?#]+)/.exec(href.trim());
	if (!m) return false;
	const [, w, s, i] = m;
	if (s !== "agents") return false;
	setSpace(winId, "agents");
	selectSpaceItem(w, "agents", i);
	return true;
}
