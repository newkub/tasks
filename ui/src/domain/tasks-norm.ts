import {
	type Comment,
	ISO,
	ISO_DT,
	type Sub,
	type Task,
	type TaskLink,
	type TimeEntry,
	uid,
} from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// Defensive migration — validates and normalizes a persisted task blob.
// Unknown/garbage fields are dropped; new optional fields are copied only
// when well-formed so older appdata blobs load cleanly.
// ---------------------------------------------------------------------------

const strArr = (v: unknown): string[] | undefined =>
	Array.isArray(v)
		? v.filter((x): x is string => typeof x === "string" && !!x)
		: undefined;

function normReactions(v: unknown): Record<string, number> | undefined {
	if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
	const out: Record<string, number> = {};
	for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
		if (typeof n === "number" && Number.isFinite(n) && n > 0) out[k] = n;
	}
	return Object.keys(out).length ? out : undefined;
}

function normComments(v: unknown): Comment[] | undefined {
	if (!Array.isArray(v)) return undefined;
	return v
		.filter((c) => c && typeof c.text === "string")
		.map((c) => ({
			id: typeof c.id === "string" && c.id ? c.id : uid(),
			text: c.text,
			at: typeof c.at === "string" ? c.at : "",
			edited: c.edited === true ? true : undefined,
			reactions: normReactions(c.reactions),
		}));
}

function normLinks(v: unknown): TaskLink[] | undefined {
	if (!Array.isArray(v)) return undefined;
	const out = v
		.filter((l) => l && typeof l.url === "string" && l.url)
		.map((l) => ({
			id: typeof l.id === "string" && l.id ? l.id : uid(),
			label: typeof l.label === "string" ? l.label : "",
			url: l.url,
		}));
	return out.length ? out : undefined;
}

function normSubs(v: unknown): Sub[] | undefined {
	if (!Array.isArray(v)) return undefined;
	return v
		.filter((s) => s && typeof s.text === "string")
		.map((s) => ({
			id: typeof s.id === "string" && s.id ? s.id : uid(),
			text: s.text,
			done: !!s.done,
		}));
}

function normTimeLog(v: unknown): TimeEntry[] | undefined {
	if (!Array.isArray(v)) return undefined;
	return v
		.filter((e) => e && typeof e.mins === "number" && Number.isFinite(e.mins))
		.map((e) => ({
			id: typeof e.id === "string" && e.id ? e.id : uid(),
			mins: Math.max(0, Math.round(e.mins)),
			note: typeof e.note === "string" ? e.note : undefined,
			at: typeof e.at === "string" ? e.at : "",
		}));
}

function normFields(v: unknown): Record<string, string> | undefined {
	if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
	const out: Record<string, string> = {};
	for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
		if (typeof val === "string") out[k] = val;
	}
	return Object.keys(out).length ? out : undefined;
}

/// True when the blob needs a rewrite (missing/garbage required fields or
/// a malformed optional field).
export function needsNorm(t: Task): boolean {
	if (
		!t ||
		typeof t !== "object" ||
		typeof t.id !== "string" ||
		typeof t.text !== "string" ||
		typeof t.done !== "boolean"
	) {
		return true;
	}
	if (t.due !== undefined && !ISO.test(t.due)) return true;
	if (
		t.priority !== undefined &&
		!["high", "med", "low"].includes(t.priority)
	) {
		return true;
	}
	if (t.col !== undefined && typeof t.col !== "string") return true;
	if (t.repeat !== undefined && t.repeat !== "daily" && t.repeat !== "weekly")
		return true;
	if (
		t.points !== undefined &&
		(typeof t.points !== "number" || !Number.isFinite(t.points))
	) {
		return true;
	}
	if (t.comments !== undefined && !Array.isArray(t.comments)) return true;
	if (t.subs !== undefined && !Array.isArray(t.subs)) return true;
	if (t.fields !== undefined && normFields(t.fields) === undefined) return true;
	if (t.assignees !== undefined && strArr(t.assignees) === undefined)
		return true;
	if (t.watchers !== undefined && strArr(t.watchers) === undefined) return true;
	if (t.blockedBy !== undefined && strArr(t.blockedBy) === undefined)
		return true;
	if (t.blocks !== undefined && strArr(t.blocks) === undefined) return true;
	if (t.folder !== undefined && typeof t.folder !== "string") return true;
	if (t.fav !== undefined && typeof t.fav !== "boolean") return true;
	if (t.remindAt !== undefined && !ISO_DT.test(t.remindAt)) return true;
	if (
		t.remindedAt !== undefined &&
		(typeof t.remindedAt !== "number" || !Number.isFinite(t.remindedAt))
	)
		return true;
	if (
		t.timerStart !== undefined &&
		(typeof t.timerStart !== "number" || !Number.isFinite(t.timerStart))
	)
		return true;
	if (t.timeLog !== undefined && !Array.isArray(t.timeLog)) return true;
	if (t.desc !== undefined && typeof t.desc !== "string") return true;
	if (t.tags !== undefined && strArr(t.tags) === undefined) return true;
	if (t.archived !== undefined && typeof t.archived !== "boolean") return true;
	if (t.inbox !== undefined && typeof t.inbox !== "boolean") return true;
	if (t.links !== undefined && !Array.isArray(t.links)) return true;
	if (t.docId !== undefined && typeof t.docId !== "string") return true;
	if (
		t.doneAt !== undefined &&
		(typeof t.doneAt !== "number" || !Number.isFinite(t.doneAt))
	)
		return true;
	return false;
}

export function normTask(t: Task): Task {
	const out: Task = {
		id: typeof t?.id === "string" && t.id ? t.id : uid(),
		text: typeof t?.text === "string" ? t.text : "",
		done: !!t?.done,
	};
	if (t?.due !== undefined && ISO.test(t.due)) out.due = t.due;
	if (t?.priority === "high" || t?.priority === "med" || t?.priority === "low")
		out.priority = t.priority;
	const comments = normComments(t?.comments);
	if (comments) out.comments = comments;
	const subs = normSubs(t?.subs);
	if (subs) out.subs = subs;
	if (typeof t?.col === "string" && t.col) out.col = t.col;
	if (t?.repeat === "daily" || t?.repeat === "weekly") out.repeat = t.repeat;
	if (
		typeof t?.points === "number" &&
		Number.isFinite(t.points) &&
		t.points > 0
	)
		out.points = Math.round(t.points);
	const fields = normFields(t?.fields);
	if (fields) out.fields = fields;
	for (const key of [
		"folder",
		"assignees",
		"watchers",
		"blockedBy",
		"blocks",
	] as const) {
		const v = key === "folder" ? undefined : strArr(t?.[key]);
		if (key === "folder") {
			if (typeof t?.folder === "string" && t.folder) out.folder = t.folder;
		} else if (v && v.length) out[key] = v;
	}
	if (t?.fav === true) out.fav = true;
	if (t?.remindAt !== undefined && ISO_DT.test(t.remindAt))
		out.remindAt = t.remindAt;
	if (typeof t?.remindedAt === "number" && Number.isFinite(t.remindedAt))
		out.remindedAt = t.remindedAt;
	if (typeof t?.timerStart === "number" && Number.isFinite(t.timerStart))
		out.timerStart = t.timerStart;
	const timeLog = normTimeLog(t?.timeLog);
	if (timeLog) out.timeLog = timeLog;
	if (typeof t?.desc === "string" && t.desc) out.desc = t.desc;
	const tags = strArr(t?.tags);
	if (tags && tags.length) out.tags = tags;
	if (t?.archived === true) out.archived = true;
	if (t?.inbox === true) out.inbox = true;
	const links = normLinks(t?.links);
	if (links) out.links = links;
	if (typeof t?.docId === "string" && t.docId) out.docId = t.docId;
	if (typeof t?.doneAt === "number" && Number.isFinite(t.doneAt))
		out.doneAt = t.doneAt;
	return out;
}
