import { signal, Text, View } from "nsh";
import { setAppData } from "../../../../../../../packages/app-sdk/src/infra/app-data";
import {
	type StatusDef,
	type TaskCtx,
	uid,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Status set editor — ClickUp-style named statuses with colors, a
// closed/open flag and an optional WIP limit (the board warns ">limit"),
// stored per list under the "statuses" app-data key. A folder row saves /
// loads whole sets per folder under "foldersets" — tasks in that folder
// resolve status labels/colors through their own set.
// ---------------------------------------------------------------------------

const COLORS = [
	"#8a93a0",
	"#f5b544",
	"#4cc38a",
	"#60a5fa",
	"#c084fc",
	"#ff6b6b",
];

function colorOf(s: StatusDef): string {
	return s.color || COLORS[0]!;
}

function cycleColor(s: StatusDef): string {
	const i = COLORS.indexOf(colorOf(s));
	return COLORS[(i + 1) % COLORS.length]!;
}

/// Editor panel for the list's status set + per-folder sets.
export function StatusEditor(props: { ctx: TaskCtx }) {
	const { ctx } = props;
	const statuses = () => ctx.statuses();
	const folderSets = () => ctx.folderSets?.() ?? {};
	const persist = (next: StatusDef[]) => {
		ctx.statuses.set(next);
		setAppData(ctx.winId, ctx.space, ctx.itemId, "statuses", next);
	};
	const persistFolders = (next: Record<string, StatusDef[]>) => {
		ctx.folderSets?.set(next);
		setAppData(ctx.winId, ctx.space, ctx.itemId, "foldersets", next);
	};
	const patch = (id: string, p: Partial<StatusDef>) =>
		persist(statuses().map((s) => (s.id === id ? { ...s, ...p } : s)));
	const add = () =>
		persist([
			...statuses(),
			{
				id: uid(),
				label: `Status ${statuses().length + 1}`,
				color: COLORS[statuses().length % COLORS.length]!,
			},
		]);
	const folderDraft = signal("");
	const folders = () => Object.keys(folderSets());
	const saveForFolder = () => {
		const f = folderDraft().trim();
		if (!f) return;
		persistFolders({ ...folderSets(), [f]: statuses() });
		folderDraft.set("");
	};
	const loadFolder = (f: string) => persist(folderSets()[f] ?? []);
	return (
		<Col
			gap={4}
			style={{
				marginHorizontal: 12,
				marginBottom: 8,
				padding: 10,
				backgroundColor: C.panel,
				borderRadius: 8,
			}}
		>
			<Text style={{ fontSize: 10, color: C.dim }}>
				STATUS SET — {statuses().length} statuses
			</Text>
			{statuses().map((s) => (
				<Row gap={6}>
					<View
						onPress={() => patch(s.id, { color: cycleColor(s) })}
						style={{
							width: 12,
							height: 12,
							borderRadius: 6,
							backgroundColor: colorOf(s),
						}}
						hoverStyle={{ opacity: 0.7 }}
					/>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Plain
							flex={1}
							value={() => s.label}
							onChange={(v) => patch(s.id, { label: v })}
						/>
					</View>
					<Tool
						label={s.closed ? "closed" : "open"}
						active={!!s.closed}
						onPress={() => patch(s.id, { closed: !s.closed })}
					/>
					<View style={{ width: 44 }}>
						<Plain
							flex={1}
							value={() => (s.wip ? String(s.wip) : "")}
							onChange={(v) => {
								const n = Number.parseInt(v, 10);
								patch(s.id, {
									wip: Number.isFinite(n) && n > 0 ? n : undefined,
								});
							}}
							placeholder="wip"
						/>
					</View>
					{statuses().length > 1 ? (
						<Tool
							label="×"
							onPress={() => persist(statuses().filter((x) => x.id !== s.id))}
						/>
					) : null}
				</Row>
			))}
			<Row gap={6}>
				<Btn label="+ status" small onPress={add} />
				<Text style={{ fontSize: 10, color: C.dim }}>
					closed = done · wip = column limit
				</Text>
			</Row>
			<Row gap={6} wrap>
				<Text style={{ fontSize: 10, color: C.dim }}>folder sets</Text>
				<View style={{ width: 110 }}>
					<Plain
						flex={1}
						value={folderDraft}
						onChange={(v) => folderDraft.set(v)}
						onSubmit={saveForFolder}
						placeholder="folder name…"
					/>
				</View>
				<Btn label="save set→folder" small onPress={saveForFolder} />
				{folders().map((f) => (
					<Row gap={4}>
						<Tool label={`▸${f}`} onPress={() => loadFolder(f)} />
						<Tool
							label="×"
							onPress={() => {
								const next = { ...folderSets() };
								delete next[f];
								persistFolders(next);
							}}
						/>
					</Row>
				))}
			</Row>
		</Col>
	);
}
