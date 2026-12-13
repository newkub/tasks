import type { Signal } from "nsh";
import { Scroll, Text, View } from "nsh";
import type { Task, TaskCtx } from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { TableRow } from "./tasks-table-row";

// ---------------------------------------------------------------------------
// Table view — ClickUp-style dense grid: select, done, task, status,
// priority, due, assignee, folder, points and every custom field column.
// Rows live in tasks-table-row.tsx (inline editing included).
// ---------------------------------------------------------------------------

const HEAD = () => ({
	fontSize: 9,
	fontWeight: "700" as const,
	color: C.dim,
	textTransform: "uppercase" as const,
});
const cell = () => ({
	paddingHorizontal: 8,
	paddingVertical: 6,
	borderBottomWidth: 0.5,
	borderBottomColor: C.border,
	justifyContent: "center" as const,
});

export function TableView(props: {
	ctx: TaskCtx;
	tasks: () => Task[];
	sel?: Signal<string[]>;
}) {
	const { ctx, tasks } = props;
	const fieldKeys = () => {
		const keys = new Set<string>();
		for (const d of ctx.fieldDefs()) keys.add(d.key);
		for (const t of tasks())
			for (const k of Object.keys(t.fields ?? {})) keys.add(k);
		return [...keys];
	};
	return (
		<Col style={{ flex: 1, minHeight: 0 }}>
			<Row
				style={{
					borderBottomWidth: 1,
					borderBottomColor: C.border,
					backgroundColor: C.panel,
				}}
			>
				{props.sel ? <View style={{ width: 28, ...cell() }} /> : null}
				<View style={{ width: 28, ...cell() }} />
				<Text style={{ flex: 2, ...cell(), ...HEAD() }}>Task</Text>
				<Text style={{ width: 80, ...cell(), ...HEAD() }}>Status</Text>
				<Text style={{ width: 60, ...cell(), ...HEAD() }}>Priority</Text>
				<Text style={{ width: 76, ...cell(), ...HEAD() }}>Due</Text>
				<Text style={{ width: 70, ...cell(), ...HEAD() }}>Assignee</Text>
				<Text style={{ width: 60, ...cell(), ...HEAD() }}>Folder</Text>
				<Text style={{ width: 48, ...cell(), ...HEAD() }}>Pts</Text>
				<Each of={fieldKeys()} key={(k) => k}>
					{(k) => (
						<Text style={{ width: 90, ...cell(), ...HEAD() }}>{k()}</Text>
					)}
				</Each>
			</Row>
			<Scroll style={{ flex: 1, minHeight: 0 }}>
				<Each of={tasks()} key={(t) => t.id}>
					{(t) => (
						<TableRow
							ctx={ctx}
							t={t}
							fieldKeys={fieldKeys}
							sel={props.sel ? { sel: props.sel, id: t().id } : undefined}
						/>
					)}
				</Each>
				{tasks().length === 0 ? (
					<Text
						style={{
							padding: 16,
							fontSize: 11,
							color: C.dim,
							textAlign: "center",
						}}
					>
						No tasks match.
					</Text>
				) : null}
			</Scroll>
		</Col>
	);
}
