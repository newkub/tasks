import { Scroll, Text } from "nsh";
import {
	addDays,
	daysOverdue,
	isOverdue,
	type Task,
	type TaskCtx,
	todayStr,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Weekly review panel — the "what did I get done" digest rendered in-app:
// done in the last 7 days (with titles), open/overdue counts, due-next-7d
// and the oldest overdue item. Pairs with the Monday notify digest in
// tasks-remind.ts (checkWeeklyReview).
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 3600 * 1000;

export function ReviewPanel(props: {
	ctx: TaskCtx;
	tasks: () => Task[];
	onDone: () => void;
}) {
	const tasks = () => props.tasks().filter((t) => !t.archived);
	const weekAgo = Date.now() - 7 * DAY_MS;
	const horizon = addDays(todayStr(), 7);
	const doneWeek = () =>
		tasks()
			.filter((t) => t.done && t.doneAt !== undefined && t.doneAt >= weekAgo)
			.sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
	const open = () => tasks().filter((t) => !t.done);
	const overdue = () => open().filter(isOverdue);
	const dueWeek = () =>
		open().filter(
			(t) =>
				t.due &&
				/^\d{4}-\d{2}-\d{2}$/.test(t.due) &&
				t.due >= todayStr() &&
				t.due <= horizon,
		);
	const stat = (label: string, n: number, color?: string) => (
		<Col
			style={{
				flex: 1,
				minWidth: 80,
				padding: 8,
				borderRadius: 8,
				backgroundColor: C.elevated,
				gap: 2,
			}}
		>
			<Text style={{ fontSize: 9, color: C.dim }}>{label}</Text>
			<Text style={{ fontSize: 16, fontWeight: "700", color: color ?? C.fg }}>
				{n}
			</Text>
		</Col>
	);
	return (
		<Col
			gap={6}
			style={{
				marginHorizontal: 12,
				marginBottom: 8,
				padding: 10,
				backgroundColor: C.panel,
				borderRadius: 8,
			}}
		>
			<Row gap={8} style={{ alignItems: "center" }}>
				<Text style={{ flex: 1, fontSize: 10, color: C.dim }}>
					WEEKLY REVIEW — last 7 days
				</Text>
				<Btn label="Close" small onPress={props.onDone} />
			</Row>
			<Row gap={6} wrap>
				{stat("DONE", doneWeek().length, C.ok)}
				{stat("OPEN", open().length)}
				{stat(
					"OVERDUE",
					overdue().length,
					overdue().length ? C.danger : undefined,
				)}
				{stat("DUE ≤7D", dueWeek().length)}
			</Row>
			<Scroll style={{ maxHeight: 160 }}>
				<Col gap={2}>
					{overdue()
						.sort((a, b) => daysOverdue(b) - daysOverdue(a))
						.slice(0, 5)
						.map((t) => (
							<Text style={{ fontSize: 10, color: C.danger }}>
								! {t.text} — {daysOverdue(t)}d late
							</Text>
						))}
					{doneWeek()
						.slice(0, 12)
						.map((t) => (
							<Text style={{ fontSize: 10, color: C.muted }}>✓ {t.text}</Text>
						))}
					{doneWeek().length === 0 && overdue().length === 0 ? (
						<Text style={{ fontSize: 10, color: C.dim }}>
							Clean week — nothing overdue, nothing completed yet.
						</Text>
					) : null}
				</Col>
			</Scroll>
		</Col>
	);
}
