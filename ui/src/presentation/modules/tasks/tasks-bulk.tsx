import type { Signal } from "nsh";
import { signal, Text, View } from "nsh";
import {
	type Priority,
	patchTask,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { bulkPatch, bulkStatus } from "../../../domain/tasks-domain";
import { deleteTasks } from "../../../infra/tasks-undo";

// ---------------------------------------------------------------------------
// Bulk edit bar — appears when the list/table selection is non-empty.
// Applies status / priority / due / assignee / favorite / delete to every
// selected task at once (ClickUp-style multi-edit).
// ---------------------------------------------------------------------------

const NEXT_PRI: Record<string, Priority | undefined> = {
	high: "med",
	med: "low",
	low: undefined,
};

export function BulkBar(props: { ctx: TaskCtx; sel: Signal<string[]> }) {
	const { ctx, sel } = props;
	const dueDraft = signal("");
	const whoDraft = signal("");
	const ids = () => sel();
	const count = () => ids().length;
	const clear = () => sel.set([]);

	const setStatusCycle = () => {
		const list = ctx.statuses();
		// Advance every selected task one status forward from its own status.
		for (const id of ids()) {
			const t = ctx.tasks().find((x) => x.id === id);
			if (!t) continue;
			const i = list.findIndex((s) => s.id === (t.col ?? "todo"));
			const next = list[(i + 1) % list.length];
			if (next) bulkStatus(ctx, [id], next.id);
		}
	};

	const setPriCycle = () => {
		// Cycle the shared priority: read the first selected task's value.
		const t = ctx.tasks().find((x) => x.id === ids()[0]);
		const cur = t?.priority;
		const next = cur === undefined ? "high" : NEXT_PRI[cur];
		bulkPatch(ctx, ids(), { priority: next });
	};

	const applyDue = () => {
		const v = dueDraft().trim();
		if (v !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
		bulkPatch(ctx, ids(), { due: v || undefined });
		dueDraft.set("");
	};

	const applyWho = () => {
		const names = whoDraft()
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
		if (!names.length) return;
		for (const id of ids()) {
			const t = ctx.tasks().find((x) => x.id === id);
			if (!t) continue;
			const merged = [...new Set([...(t.assignees ?? []), ...names])];
			patchTask(ctx, id, { assignees: merged });
		}
		whoDraft.set("");
	};

	if (count() === 0) return null;
	return (
		<Row
			gap={6}
			wrap
			style={{
				marginHorizontal: 12,
				marginBottom: 6,
				padding: 8,
				backgroundColor: C.panel,
				borderRadius: 8,
				alignItems: "center",
			}}
		>
			<Text style={{ fontSize: 11, color: C.primary, fontWeight: "600" }}>
				{count()} selected
			</Text>
			<Tool label="status →" onPress={setStatusCycle} />
			<Tool label="pri →" onPress={setPriCycle} />
			<View style={{ width: 110 }}>
				<Plain
					flex={1}
					value={dueDraft}
					onChange={(v) => dueDraft.set(v)}
					onSubmit={applyDue}
					placeholder="due YYYY-MM-DD"
				/>
			</View>
			<Btn label="set due" small onPress={applyDue} />
			<View style={{ width: 110 }}>
				<Plain
					flex={1}
					value={whoDraft}
					onChange={(v) => whoDraft.set(v)}
					onSubmit={applyWho}
					placeholder="assignee, …"
				/>
			</View>
			<Btn label="assign" small onPress={applyWho} />
			<Tool label="fav" onPress={() => bulkPatch(ctx, ids(), { fav: true })} />
			<Tool
				label="unfav"
				onPress={() => bulkPatch(ctx, ids(), { fav: undefined })}
			/>
			<Btn
				label="Delete"
				danger
				small
				onPress={() => {
					deleteTasks(ctx, ids());
					clear();
				}}
			/>
			<Tool label="clear" onPress={clear} />
		</Row>
	);
}
