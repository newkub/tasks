import type { Signal } from "nsh";
import { setAppData } from "../../../../../packages/app-sdk/src/infra/app-data";
import { notifyInfo } from "../../../../../packages/app-sdk/src/infra/notify";
import {
	addDays,
	isOverdue,
	patchTask,
	type Task,
	type TaskCtx,
	todayStr,
} from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// Due-date reminders — scans the open list for tasks whose `remindAt`
// timestamp has passed and notifies once per reminder (tracked via
// `remindedAt`). Runs on app mount and on a 60s interval. Also owns the
// morning standup digest and per-task reminder snooze.
// ---------------------------------------------------------------------------

const REMIND_WINDOW_MS = 24 * 3600 * 1000;

function dueTs(remindAt: string): number | undefined {
	// Accept "YYYY-MM-DD" (9am local) or "YYYY-MM-DD HH:mm".
	const m = remindAt.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
	if (!m) return undefined;
	const [, y, mo, d, h, mi] = m;
	return new Date(
		Number(y),
		Number(mo) - 1,
		Number(d),
		h ? Number(h) : 9,
		mi ? Number(mi) : 0,
	).getTime();
}

/// Fire reminders that are due. Safe to call repeatedly — each reminder
/// notifies once because `remindedAt` is stamped with the remind ts.
export function checkReminders(ctx: TaskCtx, now = Date.now()) {
	for (const t of ctx.tasks()) {
		if (t.done || t.archived || !t.remindAt) continue;
		const ts = dueTs(t.remindAt);
		if (ts === undefined) continue;
		// Only remind around the scheduled time (not for ancient dates).
		if (ts > now || now - ts > REMIND_WINDOW_MS) continue;
		if (t.remindedAt === ts) continue;
		patchTask(ctx, t.id, { remindedAt: ts });
		notifyInfo("Task reminder", t.text);
	}
}

// -- snooze -------------------------------------------------------------------

const pad = (n: number) => `${n}`.padStart(2, "0");

/// Format epoch ms as the remindAt string ("YYYY-MM-DD HH:mm", local).
export function fmtRemindAt(ms: number): string {
	const d = new Date(ms);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/// Push a task's reminder forward: `mins` added to the current remindAt
/// (or to now when unset/past); clears `remindedAt` so it fires again.
export function snoozeReminder(ctx: TaskCtx, t: Task, mins: number) {
	const cur = t.remindAt ? dueTs(t.remindAt) : undefined;
	const base = cur !== undefined && cur > Date.now() ? cur : Date.now();
	patchTask(ctx, t.id, {
		remindAt: fmtRemindAt(base + mins * 60000),
		remindedAt: undefined,
	});
}

/// "Snooze until tomorrow 9am" convenience.
export function snoozeTomorrow(ctx: TaskCtx, t: Task) {
	const d = new Date();
	d.setDate(d.getDate() + 1);
	d.setHours(9, 0, 0, 0);
	patchTask(ctx, t.id, {
		remindAt: fmtRemindAt(d.getTime()),
		remindedAt: undefined,
	});
}

// -- standup digest -------------------------------------------------------------

/// Once per day (after 8am local) push a notify-center summary: open,
/// overdue, due-today and high-priority counts plus the top 3 due-today
/// titles. `lastStandup` is the persisted date stamp (app-data key
/// "laststandup"); pass the signal so the check stays reactive-cheap.
export function checkStandup(
	ctx: TaskCtx,
	lastStandup: Signal<string>,
	now = new Date(),
) {
	const today = todayStr();
	if (lastStandup() === today) return;
	if (now.getHours() < 8) return;
	const open = ctx.tasks().filter((t) => !t.done && !t.archived);
	const overdue = open.filter(isOverdue);
	const dueToday = open.filter((t) => t.due === today);
	const high = open.filter((t) => t.priority === "high");
	const parts = [
		`${open.length} open`,
		overdue.length ? `${overdue.length} overdue` : "",
		`${dueToday.length} due today`,
		high.length ? `${high.length} high` : "",
	].filter(Boolean);
	const top = dueToday
		.slice(0, 3)
		.map((t) => `• ${t.text}`)
		.join("\n");
	notifyInfo("Standup", `${parts.join(" · ")}${top ? `\n${top}` : ""}`);
	lastStandup.set(today);
	setAppData(ctx.winId, ctx.space, ctx.itemId, "laststandup", today);
}

// -- weekly review --------------------------------------------------------------

/// Once per Monday (after 8am) push a weekly-review digest: done in the
/// last 7 days, still-open, overdue and due-next-7-days counts. `lastReview`
/// is the persisted Monday-date stamp (app-data key "lastreview").
export function checkWeeklyReview(
	ctx: TaskCtx,
	lastReview: Signal<string>,
	now = new Date(),
) {
	if (now.getDay() !== 1 || now.getHours() < 8) return;
	const monday = todayStr(); // called only on Monday — stamp that date
	if (lastReview() === monday) return;
	const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
	const horizon = addDays(todayStr(), 7);
	const all = ctx.tasks().filter((t) => !t.archived);
	const doneWeek = all.filter(
		(t) => t.done && t.doneAt !== undefined && t.doneAt >= weekAgo,
	).length;
	const open = all.filter((t) => !t.done);
	const overdue = open.filter(isOverdue).length;
	const dueWeek = open.filter(
		(t) => t.due && /^\d{4}-\d{2}-\d{2}$/.test(t.due) && t.due <= horizon,
	).length;
	notifyInfo(
		"Weekly review",
		`${doneWeek} done this week · ${open.length} open · ${overdue} overdue · ${dueWeek} due ≤7d`,
	);
	lastReview.set(monday);
	setAppData(ctx.winId, ctx.space, ctx.itemId, "lastreview", monday);
}
