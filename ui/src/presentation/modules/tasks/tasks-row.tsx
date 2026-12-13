import type { Signal } from "nsh";
import { signal, Text, View } from "nsh";
import { Checkbox } from "nsh/base";
import {
	daysOverdue,
	isOverdue,
	patchTask,
	priColor,
	subDone,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { TaskDetail } from "./tasks-detail";
import {
	fmtMins,
	isBlocked,
	toggleFav,
	toggleTask,
	trackedMins,
} from "../../../domain/tasks-domain";
import { deleteTasks } from "../../../infra/tasks-undo";

const NEXT_PRI: Record<string, string | undefined> = {
	high: "med",
	med: "low",
	low: undefined,
};

function hasSel(sel: Signal<string[]> | undefined, id: string): boolean {
	return !!sel && sel().includes(id);
}

/// One list row: select checkbox (bulk mode), done checkbox, text, meta
/// chips (due / priority / status / people / folder / deps / time) and the
/// favorite + delete buttons; clicking the text expands the detail editor.
export function TaskRow(props: {
	ctx: TaskCtx;
	t: () => Task;
	sel?: Signal<string[]>;
}) {
	const { ctx, t } = props;
	const open = signal(false);
	const meta = () => {
		const s = subDone(t());
		const t0 = t();
		const comments = t0.comments?.length ?? 0;
		const mins = trackedMins(t0);
		const tags = (t0.tags ?? []).map((g) => `#${g}`).join(" ");
		return [
			t0.due ? `${isOverdue(t0) ? "!" : ""}${t0.due}` : "",
			t0.priority ? `${t0.priority}●` : "",
			t0.assignees?.length ? `@${t0.assignees.join(",@")}` : "",
			t0.folder ? `▸${t0.folder}` : "",
			comments ? `💬 ${comments}` : "",
			s.total
				? `☑ ${s.done}/${s.total} ${Math.round((s.done / s.total) * 100)}%`
				: "",
			t0.points ? `+${t().points}pt` : "",
			t0.repeat ? `↻${t().repeat === "daily" ? "d" : "w"}` : "",
			tags,
			mins ? `⏱ ${fmtMins(mins)}` : "",
		]
			.filter(Boolean)
			.join("  ");
	};
	const blocked = () => isBlocked(t(), ctx.tasks());
	const toggleSel = () => {
		const sel = props.sel;
		if (!sel) return;
		sel.set(
			hasSel(sel, t().id)
				? sel().filter((x) => x !== t().id)
				: [...sel(), t().id],
		);
	};
	return (
		<Col gap={0}>
			<View
				style={{
					flexDirection: "row",
					gap: 8,
					alignItems: "center",
					paddingVertical: 5,
					paddingHorizontal: 6,
					borderRadius: 6,
					borderLeftWidth: isOverdue(t()) ? 3 : 0,
					borderLeftColor: isOverdue(t()) ? C.danger : "transparent",
					backgroundColor: hasSel(props.sel, t().id)
						? C.elevated
						: "transparent",
				}}
				hoverStyle={{ backgroundColor: C.panel }}
			>
				{props.sel ? (
					<View
						onPress={toggleSel}
						style={{
							width: 14,
							height: 14,
							borderRadius: 3,
							borderWidth: 1,
							borderColor: C.dim,
							backgroundColor: hasSel(props.sel, t().id)
								? C.primary
								: "transparent",
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						{hasSel(props.sel, t().id) ? (
							<Text style={{ fontSize: 9, color: C.onPrimary }}>✓</Text>
						) : null}
					</View>
				) : null}
				<Checkbox
					checked={t().done}
					onChange={(e) => toggleTask(ctx, t(), e.checked)}
				/>
				<View
					style={{ flex: 1, minWidth: 0 }}
					onPress={() => open.set(!open())}
				>
					<Text
						style={{
							fontSize: 13,
							color: t().done ? C.dim : C.fg,
							textDecorationLine: t().done ? "line-through" : "none",
						}}
					>
						{t().fav ? "★ " : ""}
						{t().text}
					</Text>
					{meta() ? (
						<Text style={{ fontSize: 10, color: C.dim }}>{meta()}</Text>
					) : null}
					{blocked() ? (
						<Text style={{ fontSize: 10, color: C.warning }}>⛔ blocked</Text>
					) : null}
					{isOverdue(t()) ? (
						<Text style={{ fontSize: 10, color: C.danger }}>
							overdue {daysOverdue(t())}d
						</Text>
					) : null}
				</View>
				<View
					onPress={() => toggleFav(ctx, t())}
					style={{ padding: 3 }}
					hoverStyle={{ backgroundColor: C.hover }}
				>
					<Text style={{ fontSize: 11, color: t().fav ? C.warning : C.dim }}>
						{t().fav ? "★" : "☆"}
					</Text>
				</View>
				<View
					onPress={() => {
						const cur = t().priority;
						const next = cur === undefined ? "high" : NEXT_PRI[cur];
						patchTask(ctx, t().id, {
							priority: next as Task["priority"],
						});
					}}
					style={{
						width: 14,
						height: 14,
						borderRadius: 7,
						backgroundColor: t().priority
							? priColor(t().priority)
							: "transparent",
						borderWidth: t().priority ? 0 : 1,
						borderColor: C.dim,
					}}
					hoverStyle={{ opacity: 0.7 }}
				/>
				<View
					onPress={() => open.set(!open())}
					style={{ padding: 3 }}
					hoverStyle={{ backgroundColor: C.hover }}
				>
					<Text style={{ fontSize: 10, color: C.dim }}>
						{open() ? "▾" : "▸"}
					</Text>
				</View>
				<View
					onPress={() => deleteTasks(ctx, [t().id])}
					style={{
						width: 18,
						height: 18,
						borderRadius: 9,
						alignItems: "center",
						justifyContent: "center",
					}}
					hoverStyle={{ backgroundColor: C.hover }}
				>
					<Text style={{ fontSize: 11, color: C.dim }}>×</Text>
				</View>
			</View>
			{open() ? <TaskDetail ctx={ctx} t={t} /> : null}
		</Col>
	);
}
