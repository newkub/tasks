import { Clipboard, signal, Text, View } from "nsh";
import { notifyInfo } from "../../../../../../../packages/app-sdk/src/infra/notify";
import {
	patchTask,
	type Task,
	type TaskCtx,
	type TaskLink,
	uid,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Link attachments — URLs pinned to a task, shown as chips in the detail
// editor. Click a chip copies the URL; × removes. `label` is optional
// display text (defaults to the host/path).
// ---------------------------------------------------------------------------

const URL_RE = /^[a-z][a-z0-9+.-]*:\/\//i;

function linkLabel(url: string, label: string): string {
	if (label) return label;
	try {
		const u = new URL(url);
		return u.host + u.pathname;
	} catch {
		return url;
	}
}

export function TaskLinks(props: { ctx: TaskCtx; t: () => Task }) {
	const { ctx, t } = props;
	const urlDraft = signal("");
	const labelDraft = signal("");
	const links = () => t().links ?? [];
	const add = () => {
		const url = urlDraft().trim();
		if (!URL_RE.test(url)) return;
		const link: TaskLink = {
			id: uid(),
			url,
			label: labelDraft().trim(),
		};
		patchTask(ctx, t().id, { links: [...links(), link] });
		urlDraft.set("");
		labelDraft.set("");
	};
	const remove = (id: string) =>
		patchTask(ctx, t().id, {
			links: links().filter((l) => l.id !== id),
		});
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
				LINKS
			</Text>
			<Row gap={6} wrap>
				{links().map((l) => (
					<Row gap={2} style={{ alignItems: "center" }}>
						<View
							onPress={async () => {
								await Clipboard.writeText(l.url);
								notifyInfo("Link copied", l.url);
							}}
							style={{
								flexDirection: "row",
								alignItems: "center",
								backgroundColor: C.elevated,
								borderRadius: 8,
								paddingHorizontal: 7,
								paddingVertical: 2,
							}}
							hoverStyle={{ backgroundColor: C.hover }}
						>
							<Text
								style={{
									fontSize: 10,
									color: C.primary,
									numberOfLines: 1,
									maxWidth: 200,
								}}
							>
								{linkLabel(l.url, l.label)}
							</Text>
						</View>
						<View onPress={() => remove(l.id)} style={{ padding: 2 }}>
							<Text style={{ fontSize: 10, color: C.dim }}>×</Text>
						</View>
					</Row>
				))}
			</Row>
			<Row gap={6} wrap>
				<View style={{ width: 220 }}>
					<Plain
						flex={1}
						value={urlDraft}
						onChange={(v) => urlDraft.set(v)}
						onSubmit={add}
						placeholder="https://…"
					/>
				</View>
				<View style={{ width: 110 }}>
					<Plain
						flex={1}
						value={labelDraft}
						onChange={(v) => labelDraft.set(v)}
						placeholder="label (opt)"
					/>
				</View>
				<Btn label="+ link" small onPress={add} />
				<Tool
					label="copy all"
					onPress={async () => {
						if (!links().length) return;
						await Clipboard.writeText(
							links()
								.map((l) => `${l.label || l.url}\n${l.url}`)
								.join("\n"),
						);
						notifyInfo("Links copied", `${links().length} link(s)`);
					}}
				/>
			</Row>
		</Col>
	);
}
