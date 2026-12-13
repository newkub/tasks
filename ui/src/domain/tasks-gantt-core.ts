import { ISO, type Task, todayStr } from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// Gantt geometry — day-number conversion, the visible window (`place`) and
// the shared layout constants. Split from tasks-gantt.tsx for the line cap;
// the view file adds the bar rows and the dependency-arrow overlay.
// ---------------------------------------------------------------------------

export const DAY_W = 30;
export const LABEL_W = 180;
export const ROW_H = 22;
export const MAX_DAYS = 180;

export const dayNum = (iso: string) => {
	const [y, m, d] = iso.split("-").map(Number);
	return Math.floor(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86400000);
};
export const fromDay = (n: number) => {
	const dt = new Date(n * 86400000);
	const p = (x: number) => `${x}`.padStart(2, "0");
	return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
};
export const WEEKDAYS = "SMTWTFS";

export interface Placed {
	t: Task;
	start: number;
	end: number;
}

export interface GanttPlan {
	rows: Placed[];
	undated: Task[];
	lo: number;
	hi: number;
	/// task id → row index (for dependency-arrow endpoints).
	rowOf: Map<string, number>;
}

export function place(tasks: Task[]): GanttPlan {
	const today = dayNum(todayStr());
	const dated: Placed[] = [];
	const undated: Task[] = [];
	let lo = today;
	let hi = today + 13;
	for (const t of tasks) {
		const s = t.start && ISO.test(t.start) ? dayNum(t.start) : undefined;
		const d = t.due && ISO.test(t.due) ? dayNum(t.due) : undefined;
		if (s === undefined && d === undefined) {
			undated.push(t);
			continue;
		}
		const a = Math.min(s ?? d!, d ?? s!);
		const b = Math.max(s ?? d!, d ?? s!);
		lo = Math.min(lo, a);
		hi = Math.max(hi, b);
		dated.push({ t, start: a, end: b });
	}
	lo -= 2;
	hi += 2;
	if (hi - lo > MAX_DAYS) {
		// Window around today when the range is huge.
		lo = today - 30;
		hi = today + 60;
	}
	dated.sort((a, b) => a.start - b.start || a.t.text.localeCompare(b.t.text));
	const rowOf = new Map<string, number>();
	for (const [i, r] of dated.entries()) rowOf.set(r.t.id, i);
	return { rows: dated, undated, lo, hi, rowOf };
}
