import type { Signal } from "nsh";
import { Scroll, Text, View } from "nsh";
import type { GroupKey, Task, TaskCtx } from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { allStatusDefs } from "../../../domain/tasks-domain";
import { groupTasks } from "../../../domain/tasks-filter";
import { TaskRow } from "./tasks-row";

// ---------------------------------------------------------------------------
// List view — grouped task rows (ClickUp grouping: none/priority/due/
// status/folder) with a small header per group; `sel` enables bulk select.
// ---------------------------------------------------------------------------

const GROUP_LABEL: Record<GroupKey, string> = {
	none: "",
	priority: "Priority",
	due: "Due date",
	status: "Status",
	folder: "Folder",
};

function groupTitle(key: GroupKey, name: string | undefined): string {
	if (key === "none") return "";
	const n = name ?? "—";
	return `${GROUP_LABEL[key]} · ${n === "no date" ? "NO DATE" : n.toUpperCase()}`;
}

export function TaskList(props: {
	ctx: TaskCtx;
	tasks: () => Task[];
	group: () => GroupKey;
	sel?: Signal<string[]>;
}) {
	const { ctx, tasks, group } = props;
	const groups = () => groupTasks(tasks(), group(), allStatusDefs(ctx));
	return (
		<Scroll style={{ flex: 1, minHeight: 0, padding: 12, gap: 2 }}>
			<Each of={groups()} key="index">
				{(g, gi) => (
					<>
						{group() !== "none" ? (
							<GroupHead
								group={group()}
								name={g()[0]}
								list={g()[1]}
								first={gi() === 0}
							/>
						) : null}
						<Each of={g()[1]} key={(t) => t.id}>
							{(t) => <TaskRow ctx={ctx} t={t} sel={props.sel} />}
						</Each>
					</>
				)}
			</Each>
			{tasks().length === 0 ? (
				<Text
					style={{
						padding: 16,
						fontSize: 12,
						color: C.dim,
						textAlign: "center",
					}}
				>
					No tasks match the current filters.
				</Text>
			) : null}
		</Scroll>
	);
}

/// Group header — label + count + done-% plus a slim progress bar (the
/// "progress ring/bar per group" wave-2 item; a bar fits the text header).
function GroupHead(props: {
	group: GroupKey;
	name: string | undefined;
	list: Task[];
	first: boolean;
}) {
	const list = props.list;
	const done = list.filter((x) => x.done).length;
	const pct = list.length ? Math.round((done / list.length) * 100) : 0;
	return (
		<Col gap={2} style={{ paddingTop: props.first ? 4 : 12, paddingBottom: 4 }}>
			<Text
				style={{
					fontSize: 9,
					fontWeight: "700",
					color: C.dim,
					letterSpacing: 0.5,
				}}
			>
				{groupTitle(props.group, props.name)} ({list.length}) · {pct}%
			</Text>
			<View
				style={{
					height: 2,
					borderRadius: 1,
					backgroundColor: C.elevated,
					overflow: "hidden",
				}}
			>
				<View
					style={{
						width: `${pct}%`,
						height: 2,
						borderRadius: 1,
						backgroundColor: C.ok,
					}}
				/>
			</View>
		</Col>
	);
}
