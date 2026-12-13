import {
	addDays,
	type GroupKey,
	isOverdue,
	type Priority,
	type SortKey,
	type StatusDef,
	type Task,
	todayStr,
} from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// View helpers — list filtering + sort orders + grouping for the tasks
// surface. Split out of tasks-types.ts to keep both files under the line cap.
// ---------------------------------------------------------------------------

// -- view helpers ------------------------------------------------------------

export interface FilterState {
	q: string;
	hideDone: boolean;
	prio: Priority | "all";
	overdue: boolean;
	favOnly: boolean;
}

// -- search operators ---------------------------------------------------------
// Query syntax: space-separated tokens. `key:value` operators plus free
// text (substring on the title). Supported:
//   is:open|done|overdue|blocked|fav|inbox     due:today|tomorrow|week|overdue|YYYY-MM-DD|none
//   tag:x  #x                                  pri:high|med|low   p1|p2|p3
//   @name (assignee)                           folder:x

interface Query {
	text: string;
	is?: string;
	due?: string;
	tags: string[];
	pri?: Priority;
	who?: string;
	folder?: string;
}

const PRI_ALIAS: Record<string, Priority> = {
	p1: "high",
	high: "high",
	p2: "med",
	med: "med",
	medium: "med",
	p3: "low",
	low: "low",
};

function parseQuery(q: string): Query {
	const out: Query = { text: "", tags: [] };
	const free: string[] = [];
	for (const tok of q.trim().toLowerCase().split(/\s+/).filter(Boolean)) {
		const kv = tok.match(/^([a-z]+):(\S+)$/);
		if (kv) {
			const [, k, v] = kv;
			if (k === "is") out.is = v;
			else if (k === "due") out.due = v;
			else if (k === "tag") out.tags.push(v);
			else if (k === "pri" || k === "p") out.pri = PRI_ALIAS[v];
			else if (k === "folder" || k === "in") out.folder = v;
			else free.push(tok);
			continue;
		}
		if (tok.startsWith("#") && tok.length > 1) {
			out.tags.push(tok.slice(1));
			continue;
		}
		if (tok.startsWith("@") && tok.length > 1) {
			out.who = tok.slice(1);
			continue;
		}
		const pri = PRI_ALIAS[tok];
		if (pri && !out.pri) {
			out.pri = pri;
			continue;
		}
		free.push(tok);
	}
	out.text = free.join(" ");
	return out;
}

function dueMatch(t: Task, spec: string): boolean {
	const today = todayStr();
	if (spec === "none") return t.due === undefined;
	if (spec === "overdue") return isOverdue(t);
	if (spec === "today") return t.due === today;
	if (spec === "tomorrow") return t.due === addDays(today, 1);
	if (spec === "week") {
		return (
			t.due !== undefined &&
			/^\d{4}-\d{2}-\d{2}$/.test(t.due) &&
			t.due >= today &&
			t.due <= addDays(today, 7)
		);
	}
	if (/^\d{4}-\d{2}-\d{2}$/.test(spec)) return t.due === spec;
	return true; // unknown spec — don't filter
}

function isMatch(t: Task, all: Task[], spec: string): boolean {
	switch (spec) {
		case "open":
			return !t.done;
		case "done":
			return t.done;
		case "overdue":
			return isOverdue(t);
		case "blocked":
			return (t.blockedBy ?? []).some((id) => {
				const o = all.find((x) => x.id === id);
				return !!o && !o.done;
			});
		case "fav":
			return !!t.fav;
		case "inbox":
			return !!t.inbox;
		default:
			return true;
	}
}

export function filterTasks(list: Task[], f: FilterState): Task[] {
	const query = parseQuery(f.q);
	return list.filter((t) => {
		if (f.hideDone && t.done) return false;
		if (f.prio !== "all" && t.priority !== f.prio) return false;
		if (f.overdue && !isOverdue(t)) return false;
		if (f.favOnly && !t.fav) return false;
		if (query.is && !isMatch(t, list, query.is)) return false;
		if (query.due && !dueMatch(t, query.due)) return false;
		if (query.pri && t.priority !== query.pri) return false;
		if (
			query.who &&
			!(t.assignees ?? []).some((a) => a.toLowerCase() === query.who)
		)
			return false;
		if (query.folder && t.folder?.toLowerCase() !== query.folder) return false;
		for (const tag of query.tags) {
			const hit =
				(t.tags ?? []).some((x) => x.toLowerCase() === tag) ||
				t.text.toLowerCase().includes(tag);
			if (!hit) return false;
		}
		if (query.text && !t.text.toLowerCase().includes(query.text)) return false;
		return true;
	});
}

const PRI_RANK: Record<Priority, number> = { high: 0, med: 1, low: 2 };

export function sortTasks(list: Task[], key: SortKey): Task[] {
	const out = [...list];
	if (key.startsWith("field:")) {
		// Custom-field sort — string compare on `fields[key]`, empties last.
		const k = key.slice(6);
		out.sort((a, b) =>
			(a.fields?.[k] ?? "￿").localeCompare(b.fields?.[k] ?? "￿"),
		);
	} else if (key === "alpha") out.sort((a, b) => a.text.localeCompare(b.text));
	else if (key === "due")
		out.sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
	else if (key === "prio")
		out.sort(
			(a, b) =>
				(a.priority ? PRI_RANK[a.priority] : 3) -
				(b.priority ? PRI_RANK[b.priority] : 3),
		);
	return out;
}

// -- grouping (ClickUp-style) -----------------------------------------------

/// Group label for a task under `key`; status groups resolve through the
/// list's status set so custom statuses show their label.
function groupLabel(t: Task, key: GroupKey, statuses: StatusDef[]): string {
	if (key === "priority") return t.priority ?? "none";
	if (key === "due") return t.due ?? "no date";
	if (key === "folder") return t.folder ?? "(no folder)";
	if (key === "status") {
		const s = statuses.find((x) => x.id === (t.col ?? "todo"));
		return s?.label ?? t.col ?? "todo";
	}
	return "";
}

/// Bucket tasks by the group key, preserving first-seen order.
export function groupTasks(
	list: Task[],
	key: GroupKey,
	statuses: StatusDef[] = [],
): [string, Task[]][] {
	if (key === "none") return [["", list]];
	const map = new Map<string, Task[]>();
	for (const t of list) {
		const k = groupLabel(t, key, statuses);
		map.set(k, [...(map.get(k) ?? []), t]);
	}
	return [...map.entries()];
}
