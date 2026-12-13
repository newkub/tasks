import { Scroll, Text, View } from "nsh";
import { Checkbox } from "nsh/base";
import {
	daysOverdue,
	isOverdue,
	priColor,
	type StatusDef,
	subDone,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { isBlocked, setStatus, toggleTask } from "../../../domain/tasks-domain";
import { deleteTasks } from "../../../infra/tasks-undo";

/// Kanban board — one column per status in the list's status set; each card
/// has a "move →" button that advances to the next status (no drag).
export function BoardView(props: { ctx: TaskCtx; tasks: () => Task[] }) {
	const { ctx } = props;
	const statuses = () => ctx.statuses();
	const inCol = (id: string) =>
		props.tasks().filter((t) => (t.col ?? "todo") === id);
	const nextOf = (s: StatusDef): StatusDef | undefined => {
		const list = statuses();
		return list[(list.findIndex((x) => x.id === s.id) + 1) % list.length];
	};
	return (
		<Scroll style={{ flex: 1, minHeight: 0 }} horizontal>
			<Row gap={10} style={{ padding: 12, alignItems: "flex-start" }}>
				{statuses().map((col) => (
					<Col
						gap={6}
						style={{
							width: 220,
							backgroundColor: C.panel,
							borderRadius: 10,
							padding: 10,
						}}
					>
						<Row style={{ justifyContent: "space-between" }}>
							<Text
								style={{ fontSize: 11, fontWeight: "600", color: col.color }}
							>
								{col.label}
							</Text>
							<Text
								style={{
									fontSize: 10,
									color:
										col.wip && inCol(col.id).length > col.wip
											? C.danger
											: C.dim,
								}}
							>
								{inCol(col.id).length}
								{col.wip ? `/${col.wip}` : ""}
								{col.wip && inCol(col.id).length > col.wip ? " ⚠" : ""}
							</Text>
						</Row>
						<Each of={inCol(col.id)} key={(t) => t.id}>
							{(t) => (
								<View
									style={{
										backgroundColor: C.elevated,
										borderRadius: 8,
										padding: 8,
										gap: 6,
										borderLeftWidth: isOverdue(t()) ? 3 : 0,
										borderLeftColor: isOverdue(t()) ? C.danger : "transparent",
									}}
								>
									<Row gap={6}>
										<Checkbox
											checked={t().done}
											onChange={(e) => toggleTask(ctx, t(), e.checked)}
										/>
										<Text
											style={{
												flex: 1,
												minWidth: 0,
												fontSize: 12,
												color: t().done ? C.dim : C.fg,
												textDecorationLine: t().done ? "line-through" : "none",
											}}
										>
											{t().fav ? "★ " : ""}
											{t().text}
										</Text>
									</Row>
									<Row gap={6} wrap>
										{t().priority ? (
											<Text
												style={{ fontSize: 10, color: priColor(t().priority) }}
											>
												{t().priority}●
											</Text>
										) : null}
										{t().due ? (
											<Text
												style={{
													fontSize: 10,
													color: isOverdue(t()) ? C.danger : C.dim,
												}}
											>
												{isOverdue(t()) ? `overdue ${daysOverdue(t())}d ` : ""}
												{t().due}
											</Text>
										) : null}
										{isBlocked(t(), ctx.tasks()) ? (
											<Text style={{ fontSize: 10, color: C.warning }}>⛔</Text>
										) : null}
										{t().assignees?.length ? (
											<Text style={{ fontSize: 10, color: C.dim }}>
												@{(t().assignees ?? []).join(",@")}
											</Text>
										) : null}
										{t().points ? (
											<Text style={{ fontSize: 10, color: C.dim }}>
												+{t().points}pt
											</Text>
										) : null}
										{subDone(t()).total ? (
											<Text style={{ fontSize: 10, color: C.dim }}>
												☑{subDone(t()).done}/{subDone(t()).total}{" "}
												{Math.round(
													(subDone(t()).done / subDone(t()).total) * 100,
												)}
												%
											</Text>
										) : null}
										<View style={{ flex: 1 }} />
										{nextOf(col) ? (
											<View
												onPress={() => setStatus(ctx, t(), nextOf(col)!.id)}
												style={{ paddingHorizontal: 6, paddingVertical: 2 }}
												hoverStyle={{ backgroundColor: C.hover }}
											>
												<Text style={{ fontSize: 10, color: C.muted }}>
													→{nextOf(col)!.label}
												</Text>
											</View>
										) : null}
										<View
											onPress={() => deleteTasks(ctx, [t().id])}
											style={{ padding: 2 }}
											hoverStyle={{ backgroundColor: C.hover }}
										>
											<Text style={{ fontSize: 10, color: C.dim }}>×</Text>
										</View>
									</Row>
								</View>
							)}
						</Each>
						{inCol(col.id).length === 0 ? (
							<Text style={{ fontSize: 11, color: C.dim, padding: 6 }}>
								Empty
							</Text>
						) : null}
					</Col>
				))}
			</Row>
		</Scroll>
	);
}
