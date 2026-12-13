import { signal, Text, View } from "nsh";
import { Checkbox } from "nsh/base";
import {
	type Comment,
	patchTask,
	type Sub,
	type Task,
	type TaskCtx,
	uid,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Plain, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Task activity — comments thread (edit + emoji reactions) + comment input
// and the subtask checklist + subtask input. Extracted from
// tasks-detail.tsx for the line cap; the detail editor renders this block
// between the field sections and the repeat hint.
// ---------------------------------------------------------------------------

const REACTIONS = ["👍", "❤️", "🎉"];

/// One comment row — timestamp, text (click ✎ to edit inline), reaction
/// chips and delete. Reactions are a simple emoji→count map; clicking a
/// chip bumps the count, clicking again drops it (single-user app).
function CommentRow(props: { ctx: TaskCtx; t: () => Task; c: Comment }) {
	const { ctx, t, c } = props;
	const editing = signal(false);
	const draft = signal(c.text);
	const saveEdit = () => {
		const text = draft().trim();
		if (!text || text === c.text) {
			editing.set(false);
			return;
		}
		patchTask(ctx, t().id, {
			comments: (t().comments ?? []).map((x) =>
				x.id === c.id ? { ...x, text, edited: true } : x,
			),
		});
		editing.set(false);
	};
	const react = (emoji: string) => {
		const cur = c.reactions?.[emoji] ?? 0;
		const reactions = { ...(c.reactions ?? {}) };
		const next = cur > 0 ? cur - 1 : 1;
		if (next > 0) reactions[emoji] = next;
		else delete reactions[emoji];
		patchTask(ctx, t().id, {
			comments: (t().comments ?? []).map((x) =>
				x.id === c.id
					? {
							...x,
							reactions: Object.keys(reactions).length ? reactions : undefined,
						}
					: x,
			),
		});
	};
	return (
		<Col gap={2}>
			<Row gap={6}>
				<Text style={{ fontSize: 10, color: C.dim, width: 88 }}>
					{c.at.slice(5, 16).replace("T", " ")}
					{c.edited ? " ·ed" : ""}
				</Text>
				{editing() ? (
					<View style={{ flex: 1, minWidth: 0 }}>
						<Plain
							flex={1}
							value={draft}
							onChange={(v) => draft.set(v)}
							onSubmit={saveEdit}
							placeholder="edit comment…"
						/>
					</View>
				) : (
					<Text style={{ flex: 1, fontSize: 11, color: C.muted }}>
						{c.text}
					</Text>
				)}
				{editing() ? (
					<Btn label="save" small onPress={saveEdit} />
				) : (
					<>
						<View
							onPress={() => {
								draft.set(c.text);
								editing.set(true);
							}}
							style={{ padding: 2 }}
							hoverStyle={{ backgroundColor: C.hover }}
						>
							<Text style={{ fontSize: 10, color: C.dim }}>✎</Text>
						</View>
						<View
							onPress={() =>
								patchTask(ctx, t().id, {
									comments: (t().comments ?? []).filter((x) => x.id !== c.id),
								})
							}
							style={{ padding: 2 }}
							hoverStyle={{ backgroundColor: C.hover }}
						>
							<Text style={{ fontSize: 10, color: C.dim }}>×</Text>
						</View>
					</>
				)}
			</Row>
			{!editing() ? (
				<Row gap={4} style={{ paddingLeft: 94 }}>
					{REACTIONS.map((e) => {
						const n = c.reactions?.[e] ?? 0;
						return (
							<View
								onPress={() => react(e)}
								style={{
									flexDirection: "row",
									gap: 2,
									paddingHorizontal: 5,
									paddingVertical: 1,
									borderRadius: 8,
									backgroundColor: n ? C.elevated : "transparent",
								}}
								hoverStyle={{ backgroundColor: C.hover }}
							>
								<Text style={{ fontSize: 10 }}>{e}</Text>
								{n ? (
									<Text style={{ fontSize: 9, color: C.dim }}>{n}</Text>
								) : null}
							</View>
						);
					})}
				</Row>
			) : null}
		</Col>
	);
}

export function TaskNotes(props: { ctx: TaskCtx; t: () => Task }) {
	const { ctx, t } = props;
	const id = () => t().id;
	const subDraft = signal("");
	const cmtDraft = signal("");

	const addSub = () => {
		const text = subDraft().trim();
		if (!text) return;
		const sub: Sub = { id: uid(), text, done: false };
		patchTask(ctx, id(), { subs: [...(t().subs ?? []), sub] });
		subDraft.set("");
	};

	const addComment = () => {
		const text = cmtDraft().trim();
		if (!text) return;
		const c: Comment = { id: uid(), text, at: new Date().toISOString() };
		const watchers = [
			...new Set([...(t().watchers ?? []), ...(t().assignees ?? [])]),
		];
		patchTask(ctx, id(), {
			comments: [...(t().comments ?? []), c],
			watchers: watchers.length ? watchers : undefined,
		});
		cmtDraft.set("");
	};

	return (
		<>
			{(t().comments ?? []).length > 0 ? (
				<Col gap={4} style={{ paddingLeft: 4 }}>
					{(t().comments ?? []).map((c) => (
						<CommentRow ctx={ctx} t={t} c={c} />
					))}
				</Col>
			) : null}
			<Row gap={6}>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Plain
						flex={1}
						value={cmtDraft}
						onChange={(v) => cmtDraft.set(v)}
						onSubmit={addComment}
						placeholder="Add a comment…"
					/>
				</View>
				<Btn label="Comment" small onPress={addComment} />
			</Row>

			{(t().subs ?? []).map((s) => (
				<Row gap={6} style={{ paddingLeft: 8 }}>
					<Checkbox
						checked={s.done}
						onChange={(e) =>
							patchTask(ctx, id(), {
								subs: (t().subs ?? []).map((x) =>
									x.id === s.id ? { ...x, done: e.checked } : x,
								),
							})
						}
					/>
					<Text
						style={{
							flex: 1,
							fontSize: 12,
							color: s.done ? C.dim : C.fg,
							textDecorationLine: s.done ? "line-through" : "none",
						}}
					>
						{s.text}
					</Text>
					<View
						onPress={() =>
							patchTask(ctx, id(), {
								subs: (t().subs ?? []).filter((x) => x.id !== s.id),
							})
						}
						style={{ padding: 2 }}
						hoverStyle={{ backgroundColor: C.hover }}
					>
						<Text style={{ fontSize: 10, color: C.dim }}>×</Text>
					</View>
				</Row>
			))}
			<Row gap={6}>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Plain
						flex={1}
						value={subDraft}
						onChange={(v) => subDraft.set(v)}
						onSubmit={addSub}
						placeholder="Add a subtask…"
					/>
				</View>
				<Btn label="Sub" small onPress={addSub} />
			</Row>
		</>
	);
}
