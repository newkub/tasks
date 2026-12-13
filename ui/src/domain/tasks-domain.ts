import {
	addDays,
	type ColId,
	patchTask,
	type StatusDef,
	type Task,
	type TaskCtx,
	todayStr,
	uid,
} from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// Task mutations — status sets, recurring spawn, time tracking, dependencies,
// favorites and bulk edits. Split from tasks-types.ts for the line cap.
// ---------------------------------------------------------------------------

/// Status set that applies to a task: its folder's saved set when one
/// exists, else the list-wide set.
export function statusDefsFor(ctx: TaskCtx, folder?: string): StatusDef[] {
	if (folder && ctx.folderSets) {
		const set = ctx.folderSets()[folder];
		if (set?.length) return set;
	}
	return ctx.statuses();
}

/// Union of the list set and every folder set (deduped by id) — used where
/// a single label lookup must cover folder-scoped statuses too.
export function allStatusDefs(ctx: TaskCtx): StatusDef[] {
	const out = [...ctx.statuses()];
	const seen = new Set(out.map((s) => s.id));
	for (const set of Object.values(ctx.folderSets?.() ?? {})) {
		for (const s of set ?? []) {
			if (!seen.has(s.id)) {
				seen.add(s.id);
				out.push(s);
			}
		}
	}
	return out;
}

export function statusOf(ctx: TaskCtx, t: Task): StatusDef {
	const list = statusDefsFor(ctx, t.folder);
	return (
		list.find((s) => s.id === (t.col ?? "todo")) ??
		list[0] ??
		ctx.statuses()[0] ?? { id: "todo", label: "To do", color: "#8a93a0" }
	);
}

/// True when any blocker is still open — drives the "blocked" badge.
export function isBlocked(t: Task, all: Task[]): boolean {
	return (t.blockedBy ?? []).some((id) => {
		const o = all.find((x) => x.id === id);
		return !!o && !o.done;
	});
}

/// Total tracked minutes: manual entries + the running timer.
export function trackedMins(t: Task, now = Date.now()): number {
	let m = (t.timeLog ?? []).reduce((a, e) => a + e.mins, 0);
	if (t.timerStart) m += Math.max(0, Math.round((now - t.timerStart) / 60000));
	return m;
}

export function fmtMins(m: number): string {
	if (m < 60) return `${m}m`;
	const h = Math.floor(m / 60);
	const r = m % 60;
	return r ? `${h}h ${r}m` : `${h}h`;
}

function nextOccurrence(t: Task, closed: boolean, firstOpen: ColId): Task {
	const base = t.due && /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : todayStr();
	const delta = t.repeat === "daily" ? 1 : 7;
	return {
		id: uid(),
		text: t.text,
		done: false,
		due: addDays(base, delta),
		start: t.start ? addDays(t.start, delta) : undefined,
		priority: t.priority,
		col: closed ? firstOpen : t.col,
		repeat: t.repeat,
		points: t.points,
		folder: t.folder,
		assignees: t.assignees,
		fields: t.fields,
		desc: t.desc,
		tags: t.tags,
		links: t.links,
	};
}

function firstOpenStatus(ctx: TaskCtx, folder?: string): ColId {
	return (
		statusDefsFor(ctx, folder).find((s) => !s.closed)?.id ??
		ctx.statuses().find((s) => !s.closed)?.id ??
		"todo"
	);
}

/// Checking a task done spawns the next occurrence for recurring ones.
/// `doneAt` is stamped for auto-archive; reopening clears it.
export function toggleTask(ctx: TaskCtx, t: Task, done: boolean) {
	patchTask(ctx, t.id, { done, doneAt: done ? Date.now() : undefined });
	if (done && t.repeat) {
		ctx.tasks.set([
			...ctx.tasks(),
			nextOccurrence(t, true, firstOpenStatus(ctx, t.folder)),
		]);
	}
}

/// Set the task's status; closed statuses mark it done (and spawn the next
/// occurrence for recurring tasks).
export function setStatus(ctx: TaskCtx, t: Task, statusId: ColId) {
	const def = statusDefsFor(ctx, t.folder).find((s) => s.id === statusId);
	const closed = !!def?.closed;
	patchTask(ctx, t.id, {
		col: statusId,
		done: closed,
		doneAt: closed ? Date.now() : undefined,
	});
	if (closed && !t.done && t.repeat) {
		ctx.tasks.set([
			...ctx.tasks(),
			nextOccurrence(t, true, firstOpenStatus(ctx, t.folder)),
		]);
	}
}

// -- time tracking ------------------------------------------------------------

export function timerRunning(t: Task): boolean {
	return t.timerStart !== undefined;
}

export function toggleTimer(ctx: TaskCtx, t: Task) {
	if (t.timerStart !== undefined) {
		const mins = Math.max(1, Math.round((Date.now() - t.timerStart) / 60000));
		const entry = {
			id: uid(),
			mins,
			at: new Date().toISOString(),
		};
		patchTask(ctx, t.id, {
			timerStart: undefined,
			timeLog: [...(t.timeLog ?? []), entry],
		});
	} else {
		patchTask(ctx, t.id, { timerStart: Date.now() });
	}
}

/// Add a manual time entry; `mins` may be fractional (rounded to int).
export function addTimeEntry(ctx: TaskCtx, t: Task, mins: number, note = "") {
	if (!Number.isFinite(mins) || mins <= 0) return;
	const entry = {
		id: uid(),
		mins: Math.max(1, Math.round(mins)),
		note: note.trim() || undefined,
		at: new Date().toISOString(),
	};
	patchTask(ctx, t.id, { timeLog: [...(t.timeLog ?? []), entry] });
}

export function removeTimeEntry(ctx: TaskCtx, t: Task, id: string) {
	patchTask(ctx, t.id, {
		timeLog: (t.timeLog ?? []).filter((e) => e.id !== id),
	});
}

// -- dependencies -------------------------------------------------------------

/// Link `t` blocked-by `other`; keeps the reverse `blocks` edge in sync.
export function linkDep(ctx: TaskCtx, t: Task, other: Task) {
	if ((t.blockedBy ?? []).includes(other.id)) return;
	patchTask(ctx, t.id, { blockedBy: [...(t.blockedBy ?? []), other.id] });
	patchTask(ctx, other.id, { blocks: [...(other.blocks ?? []), t.id] });
}

export function unlinkDep(ctx: TaskCtx, t: Task, otherId: string) {
	patchTask(ctx, t.id, {
		blockedBy: (t.blockedBy ?? []).filter((x) => x !== otherId),
	});
	const other = ctx.tasks().find((x) => x.id === otherId);
	if (other) {
		patchTask(ctx, otherId, {
			blocks: (other.blocks ?? []).filter((x) => x !== t.id),
		});
	}
}

// -- favorites + bulk ----------------------------------------------------------

export function toggleFav(ctx: TaskCtx, t: Task) {
	patchTask(ctx, t.id, { fav: !t.fav });
}

/// Apply one patch to every selected task id.
export function bulkPatch(ctx: TaskCtx, ids: string[], p: Partial<Task>) {
	const set = new Set(ids);
	ctx.tasks.set(ctx.tasks().map((t) => (set.has(t.id) ? { ...t, ...p } : t)));
}

/// Set status on many tasks at once (closed statuses mark them done).
export function bulkStatus(ctx: TaskCtx, ids: string[], statusId: ColId) {
	const def = ctx.statuses().find((s) => s.id === statusId);
	const closed = !!def?.closed;
	bulkPatch(ctx, ids, {
		col: statusId,
		done: closed,
		doneAt: closed ? Date.now() : undefined,
	});
}

/// Remove tasks plus dangling dep references to them.
export function removeTasks(ctx: TaskCtx, ids: string[]) {
	const set = new Set(ids);
	const keep = ctx
		.tasks()
		.filter((t) => !set.has(t.id))
		.map((t) => {
			const bb = (t.blockedBy ?? []).filter((x) => !set.has(x));
			const bl = (t.blocks ?? []).filter((x) => !set.has(x));
			if (
				bb.length === (t.blockedBy ?? []).length &&
				bl.length === (t.blocks ?? []).length
			) {
				return t;
			}
			return {
				...t,
				blockedBy: bb.length ? bb : undefined,
				blocks: bl.length ? bl : undefined,
			};
		});
	ctx.tasks.set(keep);
}
