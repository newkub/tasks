import type { Signal } from "nsh";
import { signal, Text, View } from "nsh";
import {
	patchTask,
	priColor,
	type Task,
	type TaskCtx,
	todayStr,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Calendar view — ClickUp-style month grid. Due tasks render as chips inside
// their day cell. Click a chip to arm it, then click another day cell to
// move the due date (the "drag reschedule" gesture — QuickJS has no HTML5
// drag, so select-then-target is the honest equivalent).
// ---------------------------------------------------------------------------

const DOW = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const pad = (n: number) => `${n}`.padStart(2, "0");
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function CalendarView(props: { ctx: TaskCtx; tasks: () => Task[] }) {
	const { ctx } = props;
	const tasks = props.tasks;
	const now = new Date();
	const cursor: Signal<[number, number]> = signal([
		now.getFullYear(),
		now.getMonth(),
	]);
	/// Armed task id awaiting a target day (chip-click reschedule).
	const armed = signal<string | null>(null);
	const cells = () => {
		const [y, m] = cursor();
		const first = new Date(y, m, 1);
		const start = new Date(y, m, 1 - first.getDay());
		const out: { date: string; inMonth: boolean; list: Task[] }[] = [];
		for (let i = 0; i < 42; i++) {
			const d = new Date(
				start.getFullYear(),
				start.getMonth(),
				start.getDate() + i,
			);
			const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
			out.push({
				date: iso,
				inMonth: d.getMonth() === m,
				list: tasks().filter((t) => t.due === iso),
			});
		}
		return out;
	};
	const today = todayStr();
	const shift = (n: number) =>
		cursor.update(([y, m]) => {
			const d = new Date(y, m + n, 1);
			return [d.getFullYear(), d.getMonth()];
		});
	/// Day-cell press: with an armed chip, move its due date here.
	const pickDay = (date: string) => {
		const id = armed();
		if (!id) return;
		armed.set(null);
		if (!ISO.test(date)) return;
		patchTask(ctx, id, { due: date });
	};
	return (
		<Col style={{ flex: 1, minHeight: 0, padding: 12, gap: 8 }}>
			<Row style={{ alignItems: "center", gap: 8 }}>
				<Text
					onPress={() => shift(-1)}
					style={{ fontSize: 14, color: C.muted, padding: 4 }}
				>
					‹
				</Text>
				<Text style={{ flex: 1, fontSize: 12, fontWeight: "700", color: C.fg }}>
					{new Date(cursor()[0], cursor()[1], 1).toLocaleString("en", {
						month: "long",
						year: "numeric",
					})}
				</Text>
				<Text
					onPress={() => shift(1)}
					style={{ fontSize: 14, color: C.muted, padding: 4 }}
				>
					›
				</Text>
				<Text
					onPress={() => {
						const t = new Date();
						cursor.set([t.getFullYear(), t.getMonth()]);
					}}
					style={{ fontSize: 10, color: C.primary, padding: 4 }}
				>
					today
				</Text>
			</Row>
			{armed() ? (
				<Text style={{ fontSize: 10, color: C.warning }}>
					Moving "{tasks().find((t) => t.id === armed())?.text ?? "?"}" — click
					a day to set its due date.
				</Text>
			) : (
				<Text style={{ fontSize: 9, color: C.dim }}>
					click a task chip, then a day, to reschedule
				</Text>
			)}
			<Row>
				<Each of={DOW} key={(d) => d}>
					{(d) => (
						<Text
							style={{
								flex: 1,
								fontSize: 9,
								fontWeight: "700",
								color: C.dim,
								textAlign: "center",
								paddingVertical: 4,
							}}
						>
							{d()}
						</Text>
					)}
				</Each>
			</Row>
			<View style={{ flexDirection: "row", flexWrap: "wrap", flex: 1 }}>
				<Each of={cells()} key="index">
					{(cell) => (
						<View
							onPress={() => pickDay(cell().date)}
							style={{
								width: "14.285%",
								minHeight: 64,
								padding: 3,
								borderWidth: 0.5,
								borderColor: C.border,
								backgroundColor: cell().inMonth ? "transparent" : C.panel,
							}}
						>
							<Text
								style={{
									fontSize: 9,
									color: cell().date === today ? C.primary : C.dim,
									fontWeight: cell().date === today ? "700" : "400",
								}}
							>
								{Number(cell().date.slice(8))}
							</Text>
							<Each of={cell().list} key="index">
								{(t) => (
									<View
										onPress={() =>
											armed.set(armed() === t().id ? null : t().id)
										}
										style={{
											flexDirection: "row",
											alignItems: "center",
											gap: 3,
											marginTop: 2,
											borderRadius: 3,
											backgroundColor:
												armed() === t().id ? C.elevated : "transparent",
										}}
									>
										<View
											style={{
												width: 5,
												height: 5,
												borderRadius: 3,
												backgroundColor: t().done
													? C.ok
													: priColor(t().priority),
											}}
										/>
										<Text
											style={{
												flex: 1,
												fontSize: 9,
												color: t().done ? C.dim : C.fg,
												textDecorationLine: t().done ? "line-through" : "none",
												numberOfLines: 1,
											}}
										>
											{t().text}
										</Text>
									</View>
								)}
							</Each>
						</View>
					)}
				</Each>
			</View>
		</Col>
	);
}
