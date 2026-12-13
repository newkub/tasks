import { Scroll, Text, View } from "nsh";
import {
	addDays,
	ISO,
	isOverdue,
	priColor,
	type Task,
	type TaskCtx,
	todayStr,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Heading, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { statusOf } from "../../../domain/tasks-domain";

// ---------------------------------------------------------------------------
// Dashboard view — ClickUp Insights-lite. Stat cards (open/done/points/
// overdue/due-this-week), per-status distribution bars, and the next seven
// days of due dates. All computed from the same task list; no extra state.
// ---------------------------------------------------------------------------

function Card(props: { label: string; value: string; color?: string }) {
	return (
		<View
			style={{
				flex: 1,
				minWidth: 90,
				padding: 10,
				borderRadius: 8,
				backgroundColor: C.elevated,
				gap: 2,
			}}
		>
			<Text style={{ fontSize: 9, color: C.dim, letterSpacing: 0.5 }}>
				{props.label}
			</Text>
			<Text
				style={{
					fontSize: 18,
					fontWeight: "700",
					color: props.color ?? C.fg,
				}}
			>
				{props.value}
			</Text>
		</View>
	);
}

const secBox = () => ({
	padding: 10,
	borderRadius: 8,
	backgroundColor: C.elevated,
	gap: 6,
});

export function DashboardView(props: { ctx: TaskCtx; tasks: () => Task[] }) {
	const { ctx } = props;
	const tasks = () => props.tasks();
	const open = () => tasks().filter((t) => !t.done);
	const pts = () => {
		const all = tasks().reduce((a, t) => a + (t.points ?? 0), 0);
		const dn = tasks().reduce((a, t) => a + (t.done ? (t.points ?? 0) : 0), 0);
		return { dn, all };
	};
	const weekEnd = addDays(todayStr(), 7);
	const dueWeek = () =>
		open().filter((t) => t.due && ISO.test(t.due) && t.due <= weekEnd).length;
	const overdue = () => open().filter(isOverdue).length;

	const byStatus = () => {
		const map = new Map<string, { label: string; color: string; n: number }>();
		for (const t of tasks()) {
			const s = statusOf(ctx, t);
			const e = map.get(s.id) ?? { label: s.label, color: s.color, n: 0 };
			e.n++;
			map.set(s.id, e);
		}
		return [...map.values()].sort((a, b) => b.n - a.n);
	};
	const maxStatus = () => Math.max(1, ...byStatus().map((s) => s.n));

	const upcoming = () => {
		const out: { date: string; tasks: Task[] }[] = [];
		for (let i = 0; i < 7; i++) {
			const d = addDays(todayStr(), i);
			const day = open().filter((t) => t.due === d);
			if (day.length) out.push({ date: d, tasks: day });
		}
		return out;
	};

	const prioCount = (p: "high" | "med" | "low") =>
		open().filter((t) => t.priority === p).length;

	return (
		<Scroll style={{ flex: 1, minHeight: 0 }}>
			<Col style={{ padding: 12, gap: 12 }}>
				<Row gap={8} wrap>
					<Card label="OPEN" value={String(open().length)} />
					<Card
						label="DONE"
						value={String(tasks().length - open().length)}
						color={C.ok}
					/>
					<Card label="POINTS" value={`${pts().dn}/${pts().all}`} />
					<Card
						label="OVERDUE"
						value={String(overdue())}
						color={overdue() ? C.danger : undefined}
					/>
					<Card label="DUE ≤7D" value={String(dueWeek())} />
				</Row>

				<Col style={secBox()}>
					<Heading text="By status" />
					{byStatus().map((s) => (
						<Row gap={8} style={{ alignItems: "center" }}>
							<Text style={{ width: 80, fontSize: 10, color: C.muted }}>
								{s.label}
							</Text>
							<View
								style={{
									flex: 1,
									height: 8,
									borderRadius: 4,
									backgroundColor: C.panel,
									overflow: "hidden",
								}}
							>
								<View
									style={{
										width: `${(s.n / maxStatus()) * 100}%`,
										height: 8,
										backgroundColor: s.color,
									}}
								/>
							</View>
							<Text style={{ width: 24, fontSize: 10, color: C.dim }}>
								{s.n}
							</Text>
						</Row>
					))}
				</Col>

				<Col style={secBox()}>
					<Heading text="Priority (open)" />
					<Row gap={12}>
						{(["high", "med", "low"] as const).map((p) => (
							<Text style={{ fontSize: 11, color: priColor(p) }}>
								{p} {prioCount(p)}
							</Text>
						))}
					</Row>
				</Col>

				<Col style={secBox()}>
					<Heading text="Next 7 days" />
					{upcoming().length === 0 ? (
						<Text style={{ fontSize: 10, color: C.dim }}>
							Nothing due this week.
						</Text>
					) : (
						upcoming().map((d) => (
							<Col gap={1}>
								<Text style={{ fontSize: 10, color: C.dim }}>{d.date}</Text>
								{d.tasks.slice(0, 4).map((t) => (
									<Text style={{ fontSize: 11, color: C.muted }}>
										• {t.text}
									</Text>
								))}
								{d.tasks.length > 4 ? (
									<Text style={{ fontSize: 10, color: C.dim }}>
										+{d.tasks.length - 4} more
									</Text>
								) : null}
							</Col>
						))
					)}
				</Col>
			</Col>
		</Scroll>
	);
}
