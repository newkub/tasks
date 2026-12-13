import type { KeyEvent, Signal } from "nsh";
import { effect } from "nsh";
import { appData } from "../../../../../packages/app-sdk/src/infra/app-data";
import { notifyInfo } from "../../../../../packages/app-sdk/src/infra/notify";
import {
	setTasks,
	type Task,
	type TaskCtx,
} from "../../../../../packages/app-sdk/src/domain/tasks-types";
import { toggleFav, toggleTask } from "../domain/tasks-domain";
import {
	checkReminders,
	checkStandup,
	checkWeeklyReview,
} from "./tasks-remind";
import { deleteTasks } from "./tasks-undo";

// ---------------------------------------------------------------------------
// Tasks lifecycle — the effects TasksApp mounts once: auto-archive done
// tasks after N days ("archivedays" pref), the reminder + standup ticker,
// and the creation watcher that surfaces externally-added tasks (e.g. a
// chat-side task_create writing the same app-data key) in the notify
// center. UI-created ids are suppressed via noteUiTask.
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 3600 * 1000;

/// Ids created through this app's own UI/import paths — the watcher skips
/// them so quick-add doesn't double-notify.
const uiIds = new Set<string>();

export function noteUiTask(id: string) {
	uiIds.add(id);
}
export function noteUiTasks(ids: string[]) {
	for (const id of ids) uiIds.add(id);
}

/// Per-item seen-id sets for the creation watcher.
const seen = new Map<string, Set<string>>();

/// Register the tasks lifecycle effects + the 60s reminder/standup tick.
/// Call once during TasksApp setup.
export function tasksLifecycle(ctx: TaskCtx, raw: Signal<Task[]>) {
	const key = `${ctx.winId}:${ctx.space}:${ctx.itemId}`;

	// Auto-archive: done tasks older than `archivedays` get `archived`.
	const archiveDays = appData<number>(
		ctx.winId,
		ctx.space,
		ctx.itemId,
		"archivedays",
		0,
	);
	effect(() => {
		const days = archiveDays();
		if (!days) return;
		const cutoff = Date.now() - days * DAY_MS;
		const stale = raw().filter(
			(t) =>
				t.done && !t.archived && t.doneAt !== undefined && t.doneAt < cutoff,
		);
		if (!stale.length) return;
		const ids = new Set(stale.map((t) => t.id));
		setTasks(
			ctx,
			raw().map((t) => (ids.has(t.id) ? { ...t, archived: true } : t)),
		);
	});

	// Creation watcher — arms ~3s after mount so the persisted blob's
	// initial load doesn't read as mass creation.
	let armed = false;
	setTimeout(() => {
		armed = true;
	}, 3000);
	effect(() => {
		const list = raw();
		let set = seen.get(key);
		if (!set) {
			set = new Set(list.map((t) => t.id));
			seen.set(key, set);
			return;
		}
		const fresh = list.filter((t) => !set!.has(t.id));
		for (const t of list) set!.add(t.id);
		if (!armed) return;
		const external = fresh.filter((t) => !uiIds.has(t.id));
		for (const t of external.slice(0, 3)) {
			notifyInfo("Task created", t.text);
		}
		if (external.length > 3) {
			notifyInfo("Tasks created", `${external.length} new tasks`);
		}
	});

	// Reminders + morning standup digest.
	const lastStandup = appData<string>(
		ctx.winId,
		ctx.space,
		ctx.itemId,
		"laststandup",
		"",
	);
	const lastReview = appData<string>(
		ctx.winId,
		ctx.space,
		ctx.itemId,
		"lastreview",
		"",
	);
	const tick = () => {
		checkReminders(ctx);
		checkStandup(ctx, lastStandup);
		checkWeeklyReview(ctx, lastReview);
	};
	tick();
	setInterval(tick, 60_000);
}

// -- hotkeys ------------------------------------------------------------------

/// Key handler for the app surface's `captureKeys={["n","x","d","f"]}`:
/// "n" submits the quick-add draft, "x" completes the selection, "d"
/// deletes it (5s undo), "f" toggles favorite on it. Modifier-held presses
/// are ignored so real shortcuts still work.
export function tasksHotkey(
	ctx: TaskCtx,
	raw: Signal<Task[]>,
	sel: Signal<string[]>,
	add: () => void,
) {
	return (e: KeyEvent) => {
		if (e.modifiers.control || e.modifiers.platform || e.modifiers.alt) return;
		const k = e.key.toLowerCase();
		if (k === "n") {
			add();
			return;
		}
		if (!sel().length) return;
		if (k === "x") {
			for (const id of sel()) {
				const t = raw().find((x) => x.id === id);
				if (t && !t.done) toggleTask(ctx, t, true);
			}
			sel.set([]);
		} else if (k === "d") {
			deleteTasks(ctx, sel());
			sel.set([]);
		} else if (k === "f") {
			for (const id of sel()) {
				const t = raw().find((x) => x.id === id);
				if (t) toggleFav(ctx, t);
			}
		}
	};
}
