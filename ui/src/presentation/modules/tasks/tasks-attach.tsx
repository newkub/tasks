import { Clipboard, signal, Text, View } from "nsh";
import { fsOpen, fsReveal } from "../../../../../../../packages/app-sdk/src/infra/fs";
import { notifyError, notifyInfo } from "../../../../../../../packages/app-sdk/src/infra/notify";
import {
	patchTask,
	type Task,
	type TaskAttach,
	type TaskCtx,
	uid,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { winState } from "../../../../../../../packages/app-sdk/src/infra/win";
import { AttachPicker } from "./tasks-attach-pick";

// ---------------------------------------------------------------------------
// File attachments — local paths pinned to a task. Chips open the file via
// the `fs.open` route (OS default handler); the path is copyable and
// revealable in the file manager. "browse…" opens the fs.list picker in
// tasks-attach-pick.tsx; typing a path + "+ file" attaches it directly.
// ---------------------------------------------------------------------------

const base = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
const kb = (n?: number) => (n === undefined ? "" : `${Math.ceil(n / 1024)}k`);

function openAttach(ctx: TaskCtx, a: TaskAttach) {
	void fsOpen(winState(ctx.winId), a.path).catch((e: unknown) =>
		notifyError("Open failed", e instanceof Error ? e.message : a.path),
	);
}

export function TaskAttachments(props: { ctx: TaskCtx; t: () => Task }) {
	const { ctx, t } = props;
	const pathDraft = signal("");
	const picking = signal(false);
	const atts = () => t().attach ?? [];
	const add = (path: string, name?: string, size?: number) => {
		const p = path.trim();
		if (!p) return;
		const a: TaskAttach = { id: uid(), name: name || base(p), path: p, size };
		patchTask(ctx, t().id, { attach: [...atts(), a] });
		pathDraft.set("");
	};
	const remove = (id: string) =>
		patchTask(ctx, t().id, { attach: atts().filter((a) => a.id !== id) });
	return (
		<Col gap={2} style={{ paddingLeft: 4 }}>
			<Text
				style={{
					fontSize: 9,
					fontWeight: "700",
					color: C.dim,
					letterSpacing: 0.5,
				}}
			>
				FILES
			</Text>
			<Row gap={6} wrap>
				{atts().map((a) => (
					<Row gap={2} style={{ alignItems: "center" }}>
						<View
							onPress={() => openAttach(ctx, a)}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 4,
								backgroundColor: C.elevated,
								borderRadius: 8,
								paddingHorizontal: 7,
								paddingVertical: 2,
							}}
							hoverStyle={{ backgroundColor: C.hover }}
						>
							<Text style={{ fontSize: 10, color: C.primary }}>
								📎 {a.name}
							</Text>
							{kb(a.size) ? (
								<Text style={{ fontSize: 9, color: C.dim }}>{kb(a.size)}</Text>
							) : null}
						</View>
						<Tool
							label="⧉"
							onPress={async () => {
								await Clipboard.writeText(a.path);
								notifyInfo("Path copied", a.path);
							}}
						/>
						<Tool
							label="↗"
							onPress={() => {
								void fsReveal(winState(ctx.winId), a.path).catch((e: unknown) =>
									notifyError(
										"Reveal failed",
										e instanceof Error ? e.message : a.path,
									),
								);
							}}
						/>
						<View onPress={() => remove(a.id)} style={{ padding: 2 }}>
							<Text style={{ fontSize: 10, color: C.dim }}>×</Text>
						</View>
					</Row>
				))}
			</Row>
			<Row gap={6} wrap>
				<View style={{ width: 220 }}>
					<Plain
						flex={1}
						value={pathDraft}
						onChange={(v) => pathDraft.set(v)}
						onSubmit={() => add(pathDraft())}
						placeholder="/path/to/file…"
					/>
				</View>
				<Btn label="+ file" small onPress={() => add(pathDraft())} />
				<Tool label="browse…" onPress={() => picking.set(true)} />
			</Row>
			{picking() ? (
				<AttachPicker
					ctx={ctx}
					onPick={(p, n, s) => {
						add(p, n, s);
						picking.set(false);
					}}
					onClose={() => picking.set(false)}
				/>
			) : null}
		</Col>
	);
}
