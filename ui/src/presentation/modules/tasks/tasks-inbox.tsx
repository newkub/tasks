import { Scroll, Text, View } from "nsh";
import { Checkbox } from "nsh/base";
import {
	patchTask,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { toggleTask } from "../../../domain/tasks-domain";
import { deleteTasks } from "../../../infra/tasks-undo";

// ---------------------------------------------------------------------------
// Inbox view (GTD capture) — tasks flagged `inbox` land here instead of the
// main lists. "process" clears the flag (the task then appears in every
// normal view); done/delete work as usual. Quick-add while this view is
// active sets the flag automatically (TasksApp).
// ---------------------------------------------------------------------------

export function InboxView(props: { ctx: TaskCtx; tasks: () => Task[] }) {
	const { ctx } = props;
	const process = (t: Task) => patchTask(ctx, t.id, { inbox: undefined });
	return (
		<Scroll style={{ flex: 1, minHeight: 0, padding: 12 }}>
			<Col gap={4}>
				<Text style={{ fontSize: 10, color: C.dim }}>
					INBOX — captured tasks wait here until processed into a list
				</Text>
				{props.tasks().map((t) => (
					<Row
						gap={8}
						style={{
							paddingVertical: 5,
							paddingHorizontal: 6,
							borderRadius: 6,
							backgroundColor: C.panel,
							alignItems: "center",
						}}
					>
						<Checkbox
							checked={t.done}
							onChange={(e) => toggleTask(ctx, t, e.checked)}
						/>
						<View style={{ flex: 1, minWidth: 0 }}>
							<Text
								style={{
									fontSize: 12,
									color: t.done ? C.dim : C.fg,
									textDecorationLine: t.done ? "line-through" : "none",
								}}
							>
								{t.fav ? "★ " : ""}
								{t.text}
							</Text>
							{t.due || t.priority ? (
								<Text style={{ fontSize: 10, color: C.dim }}>
									{[t.due, t.priority ? `${t.priority}●` : ""]
										.filter(Boolean)
										.join("  ")}
								</Text>
							) : null}
						</View>
						<Tool label="process →" onPress={() => process(t)} />
						<View
							onPress={() => deleteTasks(ctx, [t.id])}
							style={{ padding: 4 }}
							hoverStyle={{ backgroundColor: C.hover }}
						>
							<Text style={{ fontSize: 11, color: C.dim }}>×</Text>
						</View>
					</Row>
				))}
				{props.tasks().length === 0 ? (
					<Text style={{ fontSize: 11, color: C.dim, padding: 8 }}>
						Inbox zero — switch to the inbox view and quick-add to capture.
					</Text>
				) : null}
			</Col>
		</Scroll>
	);
}
