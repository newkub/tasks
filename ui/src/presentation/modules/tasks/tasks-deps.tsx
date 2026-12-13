import { Scroll, signal, Text, View } from "nsh";
import type { Task, TaskCtx } from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { isBlocked, linkDep, unlinkDep } from "../../../domain/tasks-domain";

// ---------------------------------------------------------------------------
// Dependencies — "blocked by" / "blocks" relations between tasks in the same
// list. The picker filters sibling tasks by text; links stay bidirectional.
// ---------------------------------------------------------------------------

function DepRow(props: {
	ctx: TaskCtx;
	t: () => Task;
	id: string;
	dir: "blockedBy" | "blocks";
}) {
	const { ctx, t, id, dir } = props;
	const other = () => ctx.tasks().find((x) => x.id === id);
	const name = () => {
		const o = other();
		if (!o) return "(deleted)";
		return o.done ? `~~${o.text}~~` : o.text;
	};
	return (
		<Row gap={6}>
			<Text style={{ fontSize: 10, color: C.dim, width: 52 }}>
				{dir === "blockedBy" ? "by" : "blocks"}
			</Text>
			<Text
				style={{
					numberOfLines: 1,
					flex: 1,
					minWidth: 0,
					fontSize: 11,
					color: other()?.done ? C.dim : C.muted,
				}}
			>
				{name()}
			</Text>
			{dir === "blockedBy" && other() && !other()!.done ? (
				<Text style={{ fontSize: 9, color: C.warning }}>open</Text>
			) : null}
			<View
				onPress={() => unlinkDep(ctx, t(), id)}
				style={{ padding: 2 }}
				hoverStyle={{ backgroundColor: C.hover }}
			>
				<Text style={{ fontSize: 10, color: C.dim }}>×</Text>
			</View>
		</Row>
	);
}

/// Blocked-by editor for the expanded task detail.
export function TaskDeps(props: { ctx: TaskCtx; t: () => Task }) {
	const { ctx, t } = props;
	const open = signal(false);
	const query = signal("");
	const candidates = () => {
		const q = query().trim().toLowerCase();
		return ctx
			.tasks()
			.filter(
				(x) =>
					x.id !== t().id &&
					!(t().blockedBy ?? []).includes(x.id) &&
					(!q || x.text.toLowerCase().includes(q)),
			)
			.slice(0, 8);
	};
	const deps = () => [
		...(t().blockedBy ?? []).map((id) => ({ id, dir: "blockedBy" as const })),
		...(t().blocks ?? []).map((id) => ({ id, dir: "blocks" as const })),
	];
	return (
		<Col gap={2} style={{ paddingLeft: 4 }}>
			<Row gap={6}>
				<Text style={{ fontSize: 10, color: C.dim, width: 52 }}>deps</Text>
				{isBlocked(t(), ctx.tasks()) ? (
					<Text style={{ fontSize: 10, color: C.danger }}>⛔ blocked</Text>
				) : null}
				<View style={{ flex: 1 }} />
				<Tool
					label={open() ? "close" : "+ link"}
					onPress={() => {
						open.set(!open());
						query.set("");
					}}
				/>
			</Row>
			{deps().map((d) => (
				<DepRow ctx={ctx} t={t} id={d.id} dir={d.dir} />
			))}
			{open() ? (
				<Col gap={2} style={{ paddingLeft: 58 }}>
					<View style={{ maxWidth: 260 }}>
						<Plain
							flex={1}
							value={query}
							onChange={(v) => query.set(v)}
							placeholder="find task to block…"
						/>
					</View>
					<Scroll style={{ maxHeight: 120 }}>
						<Each of={candidates()} key={(x) => x.id}>
							{(x) => (
								<View
									onPress={() => {
										linkDep(ctx, t(), x());
										open.set(false);
									}}
									style={{ paddingVertical: 3, paddingHorizontal: 4 }}
									hoverStyle={{ backgroundColor: C.hover }}
								>
									<Text
										style={{ numberOfLines: 1, fontSize: 11, color: C.muted }}
									>
										{x().text}
									</Text>
								</View>
							)}
						</Each>
					</Scroll>
				</Col>
			) : null}
		</Col>
	);
}
