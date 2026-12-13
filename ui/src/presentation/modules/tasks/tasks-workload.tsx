import { Scroll, Text, View } from "nsh";
import {
	isOverdue,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Workload view — ClickUp's per-assignee capacity table. One row per person
// (plus an Unassigned bucket): open/done counts, story points, overdue,
// next due date and logged hours. Sorted by open load descending.
// ---------------------------------------------------------------------------

export interface LoadRow {
	name: string;
	open: number;
	done: number;
	points: number;
	overdue: number;
	nextDue?: string;
	hours: number;
}

/// Rollup row — sums every per-person column for the footer.
interface LoadTotal {
	open: number;
	done: number;
	points: number;
	overdue: number;
	hours: number;
}

function totalsOf(rows: LoadRow[]): LoadTotal {
	return rows.reduce(
		(a, r) => ({
			open: a.open + r.open,
			done: a.done + r.done,
			points: a.points + r.points,
			overdue: a.overdue + r.overdue,
			hours: a.hours + r.hours,
		}),
		{ open: 0, done: 0, points: 0, overdue: 0, hours: 0 },
	);
}

/// "Who's free" — the assignee with the fewest open tasks (ties → fewest
/// points). Returns null when nobody has open work.
export function freestAssignee(rows: LoadRow[]): LoadRow | null {
	const candidates = rows.filter((r) => r.name !== "Unassigned" && r.open > 0);
	if (!candidates.length) return null;
	return candidates.reduce((a, b) =>
		b.open < a.open || (b.open === a.open && b.points < a.points) ? b : a,
	);
}

function todayStr(): string {
	return new Date().toISOString().slice(0, 10);
}

function rowsOf(tasks: Task[]): LoadRow[] {
	const map = new Map<string, LoadRow>();
	const bucket = (name: string) => {
		let r = map.get(name);
		if (!r) {
			r = {
				name,
				open: 0,
				done: 0,
				points: 0,
				overdue: 0,
				hours: 0,
			};
			map.set(name, r);
		}
		return r;
	};
	const today = todayStr();
	for (const t of tasks) {
		const names = t.assignees?.length ? t.assignees : ["Unassigned"];
		for (const n of names) {
			const r = bucket(n);
			for (const e of t.timeLog ?? []) r.hours += e.mins / 60;
			if (t.done) {
				r.done++;
				// Points roll up across done+open — the column is the
				// assignee's total committed estimate, not just open work.
				r.points += t.points ?? 0;
				continue;
			}
			r.open++;
			r.points += t.points ?? 0;
			if (isOverdue(t)) r.overdue++;
			if (t.due && t.due >= today && (!r.nextDue || t.due < r.nextDue)) {
				r.nextDue = t.due;
			}
		}
	}
	return [...map.values()].sort((a, b) => b.open - a.open);
}

const cell = {
	fontSize: 11,
	fontFamily: "monospace",
} as const;

function Cell(props: { flex: number; text: string; color?: string }) {
	return (
		<View style={{ flex: props.flex }}>
			<Text style={{ ...cell, color: props.color ?? C.fg }}>{props.text}</Text>
		</View>
	);
}

export function WorkloadView(props: { ctx: TaskCtx; tasks: () => Task[] }) {
	const rows = () => rowsOf(props.tasks());
	const free = () => freestAssignee(rows());
	const head = (label: string, flex: number) => (
		<View style={{ flex }}>
			<Text
				style={{
					fontSize: 9,
					fontWeight: "700",
					color: C.dim,
					letterSpacing: 0.5,
				}}
			>
				{label}
			</Text>
		</View>
	);
	return (
		<Scroll style={{ flex: 1, minHeight: 0 }}>
			<Col>
				{free() ? (
					<Text
						style={{
							paddingHorizontal: 12,
							paddingTop: 6,
							fontSize: 10,
							color: C.ok,
						}}
					>
						free: @{free()!.name} — {free()!.open} open
						{free()!.points ? ` · ${free()!.points}pts` : ""}
					</Text>
				) : null}
				<Row
					style={{
						paddingHorizontal: 12,
						paddingVertical: 6,
						gap: 8,
						borderBottomWidth: 1,
						borderBottomColor: C.border,
					}}
				>
					{head("ASSIGNEE", 3)}
					{head("OPEN", 1)}
					{head("DONE", 1)}
					{head("PTS", 1)}
					{head("OVERDUE", 1)}
					{head("NEXT DUE", 1.4)}
					{head("LOGGED", 1)}
				</Row>
				{rows().map((r) => (
					<Row
						style={{
							paddingHorizontal: 12,
							paddingVertical: 5,
							gap: 8,
							borderBottomWidth: 1,
							borderBottomColor: C.border,
						}}
					>
						<Cell
							flex={3}
							text={r.name}
							color={r.name === "Unassigned" ? C.dim : C.fg}
						/>
						<Cell flex={1} text={String(r.open)} />
						<Cell flex={1} text={String(r.done)} color={C.muted} />
						<Cell
							flex={1}
							text={r.points ? String(r.points) : "—"}
							color={C.muted}
						/>
						<Cell
							flex={1}
							text={r.overdue ? String(r.overdue) : "—"}
							color={r.overdue ? C.danger : C.muted}
						/>
						<Cell flex={1.4} text={r.nextDue ?? "—"} color={C.muted} />
						<Cell flex={1} text={`${r.hours.toFixed(1)}h`} color={C.muted} />
					</Row>
				))}
				{rows().length > 0 ? (
					<Row
						style={{
							paddingHorizontal: 12,
							paddingVertical: 6,
							gap: 8,
							borderTopWidth: 1,
							borderTopColor: C.border,
						}}
					>
						<Cell flex={3} text="TOTAL" color={C.primary} />
						<Cell flex={1} text={String(totalsOf(rows()).open)} />
						<Cell
							flex={1}
							text={String(totalsOf(rows()).done)}
							color={C.muted}
						/>
						<Cell
							flex={1}
							text={
								totalsOf(rows()).points ? String(totalsOf(rows()).points) : "—"
							}
							color={C.muted}
						/>
						<Cell
							flex={1}
							text={
								totalsOf(rows()).overdue
									? String(totalsOf(rows()).overdue)
									: "—"
							}
							color={totalsOf(rows()).overdue ? C.danger : C.muted}
						/>
						<Cell flex={1.4} text="" color={C.muted} />
						<Cell
							flex={1}
							text={`${totalsOf(rows()).hours.toFixed(1)}h`}
							color={C.muted}
						/>
					</Row>
				) : null}
				{rows().length === 0 ? (
					<Text style={{ padding: 12, fontSize: 10, color: C.dim }}>
						No tasks yet — assign people on tasks to see workload.
					</Text>
				) : null}
			</Col>
		</Scroll>
	);
}
