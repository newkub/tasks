import { Scroll, Text, View } from "nsh";
import {
	isOverdue,
	type Task,
	type TaskCtx,
	todayStr,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Heading, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { statusOf } from "../../../domain/tasks-domain";
import {
	DAY_W,
	dayNum,
	fromDay,
	LABEL_W,
	place,
	ROW_H,
	WEEKDAYS,
} from "../../../domain/tasks-gantt-core";
import { DepArrow } from "./tasks-gantt-deps";

// ---------------------------------------------------------------------------
// Gantt view — ClickUp timeline. Tasks with a `start`/`due` ISO date render
// as bars on a day grid; blockedBy deps draw elbow arrows (tasks-gantt-deps)
// from the blocker bar's right edge to the blocked bar's left edge; undated
// tasks list below. Geometry lives in tasks-gantt-core.ts.
// ---------------------------------------------------------------------------

export function GanttView(props: { ctx: TaskCtx; tasks: () => Task[] }) {
	const { ctx } = props;
	const p = () => place(props.tasks());
	const days = () => p().hi - p().lo + 1;
	const trackW = () => days() * DAY_W;
	const todayX = () => (dayNum(todayStr()) - p().lo) * DAY_W;
	const x = (n: number) => (n - p().lo) * DAY_W;

	const header = () => (
		<Row style={{ height: 18 }}>
			<View style={{ width: LABEL_W }} />
			<View style={{ width: trackW(), position: "relative" }}>
				{Array.from({ length: days() }, (_, i) => {
					const iso = fromDay(p().lo + i);
					const dow = new Date(`${iso}T00:00:00Z`).getUTCDay();
					return (
						<View
							style={{
								position: "absolute",
								left: i * DAY_W,
								width: DAY_W,
								alignItems: "center",
							}}
						>
							<Text
								style={{
									fontSize: 9,
									color: dow === 0 || dow === 6 ? C.dim : C.muted,
								}}
							>
								{WEEKDAYS[dow]}
								{Number(iso.slice(8))}
							</Text>
						</View>
					);
				})}
			</View>
		</Row>
	);

	const gridLines = () =>
		Array.from({ length: days() }, (_, i) => (
			<View
				style={{
					position: "absolute",
					left: i * DAY_W,
					top: 0,
					bottom: 0,
					width: 1,
					backgroundColor: C.border,
				}}
			/>
		));

	return (
		<Scroll style={{ flex: 1, minHeight: 0 }} horizontal>
			<Col style={{ minWidth: "100%" }}>
				{header()}
				<Scroll style={{ flex: 1, minHeight: 0 }}>
					<View style={{ position: "relative" }}>
						<Col>
							{p().rows.map((r) => {
								const st = statusOf(ctx, r.t);
								const overdue = isOverdue(r.t);
								const color = r.t.done ? C.dim : overdue ? C.danger : st.color;
								return (
									<Row style={{ height: ROW_H }}>
										<View
											style={{
												width: LABEL_W,
												paddingRight: 8,
												justifyContent: "center",
											}}
										>
											<Text
												style={{
													fontSize: 11,
													color: r.t.done ? C.dim : C.fg,
													textDecorationLine: r.t.done
														? "line-through"
														: "none",
													numberOfLines: 1,
												}}
											>
												{r.t.text}
											</Text>
										</View>
										<View
											style={{
												width: trackW(),
												position: "relative",
												borderBottomWidth: 1,
												borderBottomColor: C.border,
											}}
										>
											{gridLines()}
											<View
												style={{
													position: "absolute",
													left: todayX() - 1,
													top: 0,
													bottom: 0,
													width: 2,
													backgroundColor: C.primary,
													opacity: 0.5,
												}}
											/>
											<View
												style={{
													position: "absolute",
													left: x(r.start) + 1,
													top: 3,
													width: Math.max(
														x(r.end) - x(r.start) + DAY_W - 2,
														10,
													),
													height: ROW_H - 8,
													borderRadius: 5,
													backgroundColor: color,
													opacity: r.t.done ? 0.4 : 0.9,
												}}
											/>
										</View>
									</Row>
								);
							})}
							{p().rows.length === 0 ? (
								<Text style={{ padding: 12, fontSize: 10, color: C.dim }}>
									No dated tasks — add "from &lt;date&gt;" or a due date to see
									them here.
								</Text>
							) : null}
						</Col>
						<DepArrow plan={p()} x={x} />
					</View>
					{p().undated.length > 0 ? (
						<Col style={{ padding: 8 }}>
							<Heading text={`Undated (${p().undated.length})`} />
							{p().undated.map((t) => (
								<Text
									style={{
										fontSize: 11,
										color: t.done ? C.dim : C.muted,
									}}
								>
									{t.done ? "✓ " : "• "}
									{t.text}
								</Text>
							))}
						</Col>
					) : null}
				</Scroll>
			</Col>
		</Scroll>
	);
}
