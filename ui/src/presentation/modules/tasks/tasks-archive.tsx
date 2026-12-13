import { Scroll, Text } from "nsh";
import {
	setTasks,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { deleteTasks } from "../../../infra/tasks-undo";

// ---------------------------------------------------------------------------
// Archive view — tasks auto-archived after N done days (the "archivedays"
// pref, 0 = off) plus anything manually flagged. Restore brings a task back
// to the open lists (still done); Delete removes it for good.
// ---------------------------------------------------------------------------

export function ArchivedView(props: { ctx: TaskCtx; tasks: () => Task[] }) {
	const { ctx, tasks } = props;
	const restore = (t: Task) =>
		setTasks(
			ctx,
			ctx
				.tasks()
				.map((x) => (x.id === t.id ? { ...x, archived: undefined } : x)),
		);
	return (
		<Scroll style={{ flex: 1, minHeight: 0, padding: 12 }}>
			<Col gap={4}>
				<Text style={{ fontSize: 10, color: C.dim }}>
					ARCHIVED — done tasks parked by auto-archive or manual flag
				</Text>
				{tasks().map((t) => (
					<Row
						gap={8}
						style={{
							paddingVertical: 5,
							paddingHorizontal: 6,
							borderRadius: 6,
							backgroundColor: C.panel,
						}}
					>
						<Text
							style={{
								flex: 1,
								minWidth: 0,
								fontSize: 12,
								color: C.dim,
								textDecorationLine: "line-through",
								numberOfLines: 1,
							}}
						>
							{t.text}
						</Text>
						{t.doneAt ? (
							<Text style={{ fontSize: 10, color: C.dim }}>
								done {new Date(t.doneAt).toISOString().slice(0, 10)}
							</Text>
						) : null}
						<Tool label="restore" onPress={() => restore(t)} />
						<Tool label="delete" onPress={() => deleteTasks(ctx, [t.id])} />
					</Row>
				))}
				{tasks().length === 0 ? (
					<Text style={{ fontSize: 11, color: C.dim, padding: 8 }}>
						Nothing archived — set "archive: Nd" in the tools row to auto-park
						done tasks.
					</Text>
				) : null}
			</Col>
		</Scroll>
	);
}
