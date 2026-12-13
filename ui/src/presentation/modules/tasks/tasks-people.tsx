import { effect, signal, Text, View } from "nsh";
import {
	patchTask,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Task people/meta editors — assignees + watchers (comma-separated names),
// favorite star, folder (hierarchy grouping) and due reminder. Rendered
// inside the expanded task detail.
// ---------------------------------------------------------------------------

function PeopleList(props: {
	label: string;
	values: () => string[];
	onChange: (v: string[]) => void;
}) {
	const { label, values, onChange } = props;
	const draft = signal("");
	const add = () => {
		const names = draft()
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
		if (!names.length) return;
		const next = [...new Set([...values(), ...names])];
		onChange(next);
		draft.set("");
	};
	return (
		<Row gap={6} wrap>
			<Text style={{ fontSize: 10, color: C.dim, width: 52 }}>{label}</Text>
			{values().map((v) => (
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 3,
						backgroundColor: C.elevated,
						borderRadius: 8,
						paddingHorizontal: 7,
						paddingVertical: 2,
					}}
				>
					<Text style={{ fontSize: 10, color: C.muted }}>{v}</Text>
					<View
						onPress={() => onChange(values().filter((x) => x !== v))}
						style={{ padding: 1 }}
						hoverStyle={{ backgroundColor: C.hover }}
					>
						<Text style={{ fontSize: 9, color: C.dim }}>×</Text>
					</View>
				</View>
			))}
			<View style={{ width: 110 }}>
				<Plain
					flex={1}
					value={draft}
					onChange={(v) => draft.set(v)}
					onSubmit={add}
					placeholder="name, name…"
				/>
			</View>
			<Tool label="+" onPress={add} />
		</Row>
	);
}

/// Assignees, watchers, favorite toggle, folder and reminder for one task.
export function TaskPeople(props: { ctx: TaskCtx; t: () => Task }) {
	const { ctx, t } = props;
	const id = () => t().id;
	const folderDraft = signal("");
	const remindDraft = signal("");
	effect(() => {
		const f = t().folder ?? "";
		if (folderDraft() !== f) folderDraft.set(f);
	});
	effect(() => {
		const r = t().remindAt ?? "";
		if (remindDraft() !== r) remindDraft.set(r);
	});

	return (
		<Col gap={4} style={{ paddingLeft: 4 }}>
			<PeopleList
				label="assign"
				values={() => t().assignees ?? []}
				onChange={(v) =>
					patchTask(ctx, id(), { assignees: v.length ? v : undefined })
				}
			/>
			<PeopleList
				label="watch"
				values={() => t().watchers ?? []}
				onChange={(v) =>
					patchTask(ctx, id(), { watchers: v.length ? v : undefined })
				}
			/>
			<Row gap={6} wrap>
				<Text style={{ fontSize: 10, color: C.dim, width: 52 }}>meta</Text>
				<Tool
					label={t().fav ? "★ favorited" : "☆ favorite"}
					active={!!t().fav}
					onPress={() => patchTask(ctx, id(), { fav: !t().fav })}
				/>
				<View style={{ width: 120 }}>
					<Plain
						flex={1}
						value={folderDraft}
						onChange={(v) => {
							folderDraft.set(v);
							patchTask(ctx, id(), { folder: v.trim() || undefined });
						}}
						placeholder={t().folder ?? "folder…"}
					/>
				</View>
				<View style={{ width: 150 }}>
					<Plain
						flex={1}
						value={remindDraft}
						onChange={(v) => {
							remindDraft.set(v);
							const ok =
								v.trim() === "" ||
								/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?$/.test(v.trim());
							if (ok)
								patchTask(ctx, id(), {
									remindAt: v.trim() || undefined,
									remindedAt: undefined,
								});
						}}
						onSubmit={() =>
							patchTask(ctx, id(), {
								remindAt: remindDraft().trim() || undefined,
								remindedAt: undefined,
							})
						}
						placeholder={
							t().remindAt
								? `remind ${t().remindAt}`
								: "remind YYYY-MM-DD[ HH:mm]"
						}
					/>
				</View>
			</Row>
		</Col>
	);
}
