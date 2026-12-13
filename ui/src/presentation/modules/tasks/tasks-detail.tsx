import { effect, signal, Text } from "nsh";
import {
	PRIORITIES,
	type Priority,
	patchTask,
	type Repeat,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import {
	Btn,
	C,
	Col,
	Hint,
	Mono,
	Plain,
	Row,
	Tool,
} from "../../../../../../../packages/app-sdk/src/shared/ui";
import { handoffToAgent } from "../../../infra/tasks-agent";
import { TaskAttachments } from "./tasks-attach";
import { TaskDeps } from "./tasks-deps";
import { TaskDesc } from "./tasks-desc";
import { TaskDocLink } from "./tasks-doclink";
import { setStatus, statusOf } from "../../../domain/tasks-domain";
import { duplicateTask, syncFuture } from "../../../domain/tasks-dup";
import { TaskFields } from "./tasks-fields";
import { TaskLinks } from "./tasks-links";
import { TaskNotes } from "./tasks-notes";
import { TaskPeople } from "./tasks-people";
import { snoozeReminder, snoozeTomorrow } from "../../../infra/tasks-remind";
import { TaskTime } from "./tasks-time";
import { deleteTasks } from "../../../infra/tasks-undo";

const REPEATS: (Repeat | "")[] = ["", "daily", "weekly"];

/// Expanded task editor — status picker, due date, priority, repeat, story
/// points, custom fields, people/deps/time sections, comments, subtasks.
export function TaskDetail(props: { ctx: TaskCtx; t: () => Task }) {
	const { ctx, t } = props;
	const id = () => t().id;
	const dueDraft = signal("");
	const ptsDraft = signal("");

	effect(() => {
		const d = t().due ?? "";
		if (dueDraft() !== d) dueDraft.set(d);
	});
	effect(() => {
		const p = t().points !== undefined ? String(t().points) : "";
		if (ptsDraft() !== p) ptsDraft.set(p);
	});

	const cycle = <T extends string>(
		list: readonly T[],
		cur: T | undefined,
		key: "priority" | "repeat",
	) => {
		const i = list.indexOf((cur ?? "") as T);
		const next = list[(i + 1) % list.length];
		patchTask(ctx, id(), { [key]: next || undefined } as Partial<Task>);
	};

	const statuses = () => ctx.statuses();
	const curStatus = () => statusOf(ctx, t());
	const nextStatus = () => {
		const list = statuses();
		const i = list.findIndex((s) => s.id === curStatus().id);
		return list[(i + 1) % list.length];
	};

	const priLabel = () => {
		const p = t().priority;
		return p ? `${p} ●` : "prio";
	};

	return (
		<Col style={{ paddingLeft: 30, gap: 6, paddingBottom: 6 }}>
			<Row wrap gap={6}>
				<Tool
					label={`status: ${curStatus().label}`}
					onPress={() => {
						const n = nextStatus();
						if (n) setStatus(ctx, t(), n.id);
					}}
				/>
				<Plain
					width={120}
					value={dueDraft}
					onChange={(v) => {
						dueDraft.set(v);
						if (v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v))
							patchTask(ctx, id(), { due: v || undefined });
					}}
					onSubmit={() =>
						patchTask(ctx, id(), {
							due: /^\d{4}-\d{2}-\d{2}$/.test(dueDraft())
								? dueDraft()
								: undefined,
						})
					}
					placeholder="due YYYY-MM-DD"
				/>
				<Tool
					label={priLabel}
					onPress={() =>
						cycle<Priority | "">(PRIORITIES, t().priority, "priority")
					}
				/>
				<Tool
					label={`repeat: ${t().repeat ?? "—"}`}
					onPress={() => cycle<Repeat | "">(REPEATS, t().repeat, "repeat")}
				/>
				<Plain
					width={46}
					value={ptsDraft}
					onChange={(v) => {
						ptsDraft.set(v);
						const n = Number.parseInt(v, 10);
						patchTask(ctx, id(), {
							points: Number.isFinite(n) && n > 0 ? n : undefined,
						});
					}}
					placeholder="pts"
				/>
				<Btn
					label="Delete"
					danger
					small
					onPress={() => deleteTasks(ctx, [id()])}
				/>
				<Tool label="⧉ dup" onPress={() => duplicateTask(ctx, t())} />
				{t().repeat ? (
					<Tool label="↻→future" onPress={() => syncFuture(ctx, t())} />
				) : null}
				<Tool label="→ agent" onPress={() => handoffToAgent(ctx, t())} />
			</Row>
			{t().remindAt ? (
				<Row gap={6}>
					<Text style={{ fontSize: 10, color: C.dim, width: 52 }}>
						reminder
					</Text>
					<Mono size={10} color={C.muted}>
						{t().remindAt}
					</Mono>
					<Tool label="+1h" onPress={() => snoozeReminder(ctx, t(), 60)} />
					<Tool label="+1d" onPress={() => snoozeReminder(ctx, t(), 1440)} />
					<Tool label="tomorrow" onPress={() => snoozeTomorrow(ctx, t())} />
				</Row>
			) : null}

			<TaskPeople ctx={ctx} t={t} />
			<TaskDeps ctx={ctx} t={t} />
			<TaskTime ctx={ctx} t={t} />
			<TaskFields ctx={ctx} t={t} />
			<TaskDesc ctx={ctx} t={t} />
			<TaskLinks ctx={ctx} t={t} />
			<TaskAttachments ctx={ctx} t={t} />
			<TaskDocLink ctx={ctx} t={t} />
			<TaskNotes ctx={ctx} t={t} />
			<Hint
				text={
					t().repeat
						? `Repeats ${t().repeat} — checking done spawns the next occurrence.`
						: "Set repeat to daily/weekly for recurring tasks."
				}
			/>
		</Col>
	);
}
