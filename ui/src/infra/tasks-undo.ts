import { signal } from "nsh";
import {
	setTasks,
	type Task,
	type TaskCtx,
} from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// Undoable delete — deletes stash the removed rows for 5s; the TasksApp
// undo chip restores them. Kept out of tasks-domain.ts for the line cap.
// ---------------------------------------------------------------------------

export interface PendingDelete {
	ctx: TaskCtx;
	tasks: Task[];
	timer: ReturnType<typeof setTimeout>;
}

/// Latest pending delete — the TasksApp undo chip reads this signal.
export const pendingDelete = signal<PendingDelete | null>(null);

/// Strip the deleted ids from the list, cleaning dangling dep refs the
/// same way removeTasks does, then persist via setTasks.
function keptWithout(ctx: TaskCtx, set: Set<string>): Task[] {
	return ctx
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
}

/// Delete with a 5-second undo window.
export function deleteTasks(ctx: TaskCtx, ids: string[]) {
	const set = new Set(ids);
	const removed = ctx.tasks().filter((t) => set.has(t.id));
	if (!removed.length) return;
	setTasks(ctx, keptWithout(ctx, set));
	const prev = pendingDelete();
	if (prev) clearTimeout(prev.timer);
	pendingDelete.set({
		ctx,
		tasks: removed,
		timer: setTimeout(() => pendingDelete.set(null), 5000),
	});
}

/// Restore the pending delete (no-op when the window expired or a newer
/// delete replaced it).
export function undoDelete() {
	const p = pendingDelete();
	if (!p) return;
	clearTimeout(p.timer);
	pendingDelete.set(null);
	const have = new Set(p.ctx.tasks().map((t) => t.id));
	setTasks(p.ctx, [
		...p.tasks.filter((t) => !have.has(t.id)),
		...p.ctx.tasks(),
	]);
}
