import { Scroll, signal, Text, View } from "nsh";
import {
	addDays,
	isOverdue,
	type Task,
	type TaskCtx,
	todayStr,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { TaskDetail } from "./tasks-detail";

// ---------------------------------------------------------------------------
// Matrix view — Eisenhower urgent×important quadrants. Urgent = overdue or
// due within a day; important = high priority or favorited. Clicking a task
// expands the full detail editor inline (same as the list view) so every
// field stays editable; quadrant membership is derived, not stored.
// ---------------------------------------------------------------------------

interface Quad {
	key: string;
	title: string;
	hint: string;
	color: string;
}

const QUADS: Quad[] = [
	{ key: "q1", title: "DO FIRST", hint: "urgent + important", color: C.danger },
	{
		key: "q2",
		title: "SCHEDULE",
		hint: "important, not urgent",
		color: C.warning,
	},
	{
		key: "q3",
		title: "DELEGATE",
		hint: "urgent, not important",
		color: C.primary,
	},
	{ key: "q4", title: "ELIMINATE", hint: "neither", color: C.dim },
];

function urgent(t: Task): boolean {
	if (isOverdue(t)) return true;
	return t.due !== undefined && t.due <= addDays(todayStr(), 1);
}

function important(t: Task): boolean {
	return t.priority === "high" || !!t.fav;
}

function quadOf(t: Task): string {
	const u = urgent(t);
	const i = important(t);
	if (u && i) return "q1";
	if (i) return "q2";
	if (u) return "q3";
	return "q4";
}

/// One matrix cell — header + open task rows; click expands the detail.
function QuadCell(props: { ctx: TaskCtx; q: Quad; tasks: Task[] }) {
	const { ctx, q } = props;
	const openId = signal<string | null>(null);
	return (
		<Col
			style={{
				flex: 1,
				minWidth: 180,
				backgroundColor: C.panel,
				borderRadius: 8,
				padding: 8,
				gap: 4,
			}}
		>
			<Text style={{ fontSize: 10, fontWeight: "700", color: q.color }}>
				{q.title} · {props.tasks.length}
			</Text>
			<Text style={{ fontSize: 9, color: C.dim }}>{q.hint}</Text>
			{props.tasks.map((t) => (
				<Col gap={0}>
					<View
						onPress={() => openId.set(openId() === t.id ? null : t.id)}
						style={{
							paddingVertical: 4,
							paddingHorizontal: 4,
							borderRadius: 4,
						}}
						hoverStyle={{ backgroundColor: C.hover }}
					>
						<Text
							style={{
								fontSize: 11,
								color: t.done ? C.dim : C.fg,
							}}
						>
							{t.fav ? "★ " : ""}
							{t.text}
						</Text>
						{t.due || t.priority ? (
							<Text style={{ fontSize: 9, color: C.dim }}>
								{[t.due, t.priority ? `${t.priority}●` : ""]
									.filter(Boolean)
									.join("  ")}
							</Text>
						) : null}
					</View>
					{openId() === t.id ? (
						<TaskDetail
							ctx={ctx}
							t={() => ctx.tasks().find((x) => x.id === t.id) ?? t}
						/>
					) : null}
				</Col>
			))}
			{props.tasks.length === 0 ? (
				<Text style={{ fontSize: 10, color: C.dim, padding: 4 }}>—</Text>
			) : null}
		</Col>
	);
}

export function MatrixView(props: { ctx: TaskCtx; tasks: () => Task[] }) {
	const { ctx } = props;
	const open = () => props.tasks().filter((t) => !t.done && !t.archived);
	return (
		<Scroll style={{ flex: 1, minHeight: 0 }}>
			<Row gap={8} style={{ padding: 12, alignItems: "flex-start" }} wrap>
				{QUADS.map((q) => (
					<QuadCell
						ctx={ctx}
						q={q}
						tasks={open().filter((t) => quadOf(t) === q.key)}
					/>
				))}
			</Row>
		</Scroll>
	);
}
