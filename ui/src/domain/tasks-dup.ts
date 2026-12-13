import {
	setTasks,
	type Task,
	type TaskCtx,
	uid,
} from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// Task duplication + recurring "apply to future" — split from
// tasks-domain.ts for the 250-line cap.
// ---------------------------------------------------------------------------

/// Clone a task as an open copy ("(copy)" suffix, fresh id, no done/timer/
/// reminder/archive/inbox/doc state). Comments, subtasks, links, fields
/// and dependency edges carry over.
export function duplicateTask(ctx: TaskCtx, t: Task): Task {
	const copy: Task = {
		...t,
		id: uid(),
		text: `${t.text} (copy)`,
		done: false,
		doneAt: undefined,
		timerStart: undefined,
		timeLog: undefined,
		remindAt: undefined,
		remindedAt: undefined,
		archived: undefined,
		inbox: undefined,
		docId: undefined,
	};
	setTasks(ctx, [...ctx.tasks(), copy]);
	return copy;
}

/// Open recurring siblings of `t` — same repeat rule + same title. Used by
/// the "apply to future" action in the detail editor.
export function futureOccurrences(ctx: TaskCtx, t: Task): Task[] {
	if (!t.repeat) return [];
	return ctx
		.tasks()
		.filter(
			(x) =>
				x.id !== t.id &&
				!x.done &&
				!x.archived &&
				x.repeat === t.repeat &&
				x.text === t.text,
		);
}

/// Fields a recurring edit may propagate to already-spawned future
/// occurrences (title stays per-occurrence; dates keep their own offset).
const SYNC_KEYS = [
	"priority",
	"points",
	"folder",
	"assignees",
	"watchers",
	"fields",
	"desc",
	"tags",
	"links",
] as const;

/// Copy the syncable fields of `t` onto every open future occurrence.
/// Returns the number of tasks patched.
export function syncFuture(ctx: TaskCtx, t: Task): number {
	const fut = futureOccurrences(ctx, t);
	if (!fut.length) return 0;
	const ids = new Set(fut.map((x) => x.id));
	const patch: Partial<Task> = {};
	for (const k of SYNC_KEYS) {
		(patch as Record<string, unknown>)[k] = t[k];
	}
	setTasks(
		ctx,
		ctx.tasks().map((x) => (ids.has(x.id) ? { ...x, ...patch } : x)),
	);
	return fut.length;
}
