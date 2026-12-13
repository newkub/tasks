import type { Signal } from "nsh";
import { Text, View } from "nsh";
import { Checkbox } from "nsh/base";
import {
	daysOverdue,
	ISO,
	isOverdue,
	type Priority,
	patchTask,
	priColor,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Mono, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { EditableCell } from "./tasks-cell";
import { isBlocked, statusOf, toggleTask } from "../../../domain/tasks-domain";

// ---------------------------------------------------------------------------
// Table row — one task's grid cells with inline editing (due ISO, priority
// cycle, assignee/folder/points text) plus the custom-field columns.
// Extracted from tasks-table.tsx for the 250-line cap.
// ---------------------------------------------------------------------------

const cell = () => ({
	paddingHorizontal: 8,
	paddingVertical: 6,
	borderBottomWidth: 0.5,
	borderBottomColor: C.border,
	justifyContent: "center" as const,
});

/// Priority cycle order for the cell's click-to-advance.
const PRI_ORDER: (Priority | undefined)[] = ["high", "med", "low", undefined];

export function TableRow(props: {
	ctx: TaskCtx;
	t: () => Task;
	sel?: { sel: Signal<string[]>; id: string };
	fieldKeys: () => string[];
}) {
	const { ctx, t } = props;
	const id = () => t().id;
	return (
		<Row style={{ borderBottomWidth: 0.5, borderBottomColor: C.border }}>
			{props.sel ? (
				<View style={{ width: 28, ...cell(), alignItems: "center" }}>
					<SelBox sel={props.sel.sel} id={props.sel.id} />
				</View>
			) : null}
			<View style={{ width: 28, ...cell(), alignItems: "center" }}>
				<Checkbox
					checked={t().done}
					onChange={(e: { checked: boolean }) =>
						toggleTask(ctx, t(), e.checked)
					}
				/>
			</View>
			<Text
				style={{
					flex: 2,
					...cell(),
					fontSize: 11,
					color: t().done ? C.dim : C.fg,
					textDecorationLine: t().done ? "line-through" : "none",
				}}
			>
				{t().fav ? "★ " : ""}
				{isBlocked(t(), ctx.tasks()) ? "⛔ " : ""}
				{t().text}
			</Text>
			<View
				style={{
					width: 80,
					...cell(),
					flexDirection: "row",
					gap: 4,
					alignItems: "center",
				}}
			>
				<View
					style={{
						width: 6,
						height: 6,
						borderRadius: 3,
						backgroundColor: statusOf(ctx, t()).color,
					}}
				/>
				<Mono size={9} color={C.muted}>
					{statusOf(ctx, t()).label}
				</Mono>
			</View>
			<View
				style={{
					width: 60,
					...cell(),
					flexDirection: "row",
					gap: 4,
					alignItems: "center",
				}}
			>
				<View
					style={{
						width: 6,
						height: 6,
						borderRadius: 3,
						backgroundColor: priColor(t().priority),
					}}
				/>
				<Tool
					label={t().priority ?? "—"}
					onPress={() => {
						const i = PRI_ORDER.indexOf(t().priority);
						patchTask(ctx, id(), {
							priority: PRI_ORDER[(i + 1) % PRI_ORDER.length],
						});
					}}
				/>
			</View>
			<View style={{ width: 76, ...cell() }}>
				<EditableCell
					width={68}
					text={() => t().due ?? ""}
					accept={(v) => v === "" || ISO.test(v)}
					onSet={(v) =>
						patchTask(ctx, id(), { due: ISO.test(v) ? v : undefined })
					}
				/>
				{isOverdue(t()) ? (
					<Mono size={9} color={C.danger}>
						!{daysOverdue(t())}d
					</Mono>
				) : null}
			</View>
			<View style={{ width: 70, ...cell() }}>
				<EditableCell
					width={62}
					text={() => (t().assignees ?? []).join(", ")}
					onSet={(v) => {
						const names = v
							.split(",")
							.map((s) => s.trim())
							.filter(Boolean);
						patchTask(ctx, id(), {
							assignees: names.length ? names : undefined,
						});
					}}
					placeholder="name, …"
				/>
			</View>
			<View style={{ width: 60, ...cell() }}>
				<EditableCell
					width={52}
					text={() => t().folder ?? ""}
					onSet={(v) => patchTask(ctx, id(), { folder: v.trim() || undefined })}
				/>
			</View>
			<View style={{ width: 48, ...cell() }}>
				<EditableCell
					width={40}
					text={() => (t().points ? String(t().points) : "")}
					accept={(v) => v === "" || /^\d*$/.test(v)}
					onSet={(v) => {
						const n = Number.parseInt(v, 10);
						patchTask(ctx, id(), {
							points: Number.isFinite(n) && n > 0 ? n : undefined,
						});
					}}
				/>
			</View>
			<Each of={props.fieldKeys()} key={(k) => k}>
				{(k) => (
					<View style={{ width: 90, ...cell() }}>
						<Mono size={9} color={C.muted}>
							{t().fields?.[k()] ?? "—"}
						</Mono>
					</View>
				)}
			</Each>
		</Row>
	);
}

/// Local copy of the selection checkbox (kept here so tasks-table.tsx only
/// owns the header + scroll chrome).
function SelBox(props: { sel: Signal<string[]>; id: string }) {
	const on = () => props.sel().includes(props.id);
	return (
		<View
			onPress={() =>
				props.sel.set(
					on()
						? props.sel().filter((x) => x !== props.id)
						: [...props.sel(), props.id],
				)
			}
			style={{
				width: 12,
				height: 12,
				borderRadius: 3,
				borderWidth: 1,
				borderColor: C.dim,
				backgroundColor: on() ? C.primary : "transparent",
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			{on() ? <Text style={{ fontSize: 8, color: C.onPrimary }}>✓</Text> : null}
		</View>
	);
}
