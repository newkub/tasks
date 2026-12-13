import { Scroll, signal, Text, View } from "nsh";
import {
	isOverdue,
	type Priority,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { TaskDetail } from "./tasks-detail";
import { toggleTask } from "../../../domain/tasks-domain";
import { Pomodoro, setPomoFocus } from "./tasks-pomo";

// ---------------------------------------------------------------------------
// Focus mode — one task at a time: the highest-priority/earliest-due open
// task gets the full detail editor plus the pomodoro timer. ←/→ (or the
// buttons) walk the queue; "done → next" completes and advances.
// ---------------------------------------------------------------------------

const PRI_RANK: Record<Priority, number> = { high: 0, med: 1, low: 2 };

/// Focus queue: open, non-archived, non-inbox tasks — overdue first, then
/// by due date, then priority.
function queueOf(tasks: Task[]): Task[] {
	return tasks
		.filter((t) => !t.done && !t.archived && !t.inbox)
		.sort((a, b) => {
			const ao = isOverdue(a) ? 0 : 1;
			const bo = isOverdue(b) ? 0 : 1;
			if (ao !== bo) return ao - bo;
			const ad = a.due ?? "9999";
			const bd = b.due ?? "9999";
			if (ad !== bd) return ad.localeCompare(bd);
			return (
				(a.priority ? PRI_RANK[a.priority] : 3) -
				(b.priority ? PRI_RANK[b.priority] : 3)
			);
		});
}

export function FocusView(props: { ctx: TaskCtx; tasks: () => Task[] }) {
	const { ctx } = props;
	/// Index into the queue; -1 = not yet positioned (start at head).
	const idx = signal(-1);
	const queue = () => queueOf(props.tasks());
	const cur = (): Task | undefined => {
		const q = queue();
		if (!q.length) return undefined;
		const i = idx() < 0 ? 0 : Math.min(idx(), q.length - 1);
		return q[i];
	};
	const pos = () => {
		const q = queue();
		const c = cur();
		if (!c) return "0/0";
		return `${q.indexOf(c) + 1}/${q.length}`;
	};
	const step = (d: number) => {
		const q = queue();
		if (!q.length) return;
		const i = q.indexOf(cur()!);
		idx.set(Math.max(0, Math.min(q.length - 1, (i < 0 ? 0 : i) + d)));
	};
	const doneNext = () => {
		const t = cur();
		if (!t) return;
		toggleTask(ctx, t, true);
		step(1);
	};
	// Keep the pomodoro notification label in sync with the focused task.
	setPomoFocus(cur()?.text ?? "");
	return (
		<Scroll style={{ flex: 1, minHeight: 0 }}>
			<Col style={{ padding: 12, gap: 10 }}>
				<Row gap={8} style={{ alignItems: "center" }}>
					<Text style={{ fontSize: 10, color: C.dim }}>FOCUS</Text>
					<Text style={{ fontSize: 10, color: C.muted }}>{pos()}</Text>
					<View style={{ flex: 1 }} />
					<Btn label="← prev" small onPress={() => step(-1)} />
					<Btn label="next →" small onPress={() => step(1)} />
					<Btn label="done → next" primary small onPress={doneNext} />
				</Row>
				<Pomodoro compact />
				{cur() ? (
					<TaskDetail
						ctx={ctx}
						t={() => ctx.tasks().find((x) => x.id === cur()!.id) ?? cur()!}
					/>
				) : (
					<Text style={{ fontSize: 11, color: C.dim, padding: 8 }}>
						Nothing to focus on — inbox zero and all open tasks done.
					</Text>
				)}
			</Col>
		</Scroll>
	);
}
