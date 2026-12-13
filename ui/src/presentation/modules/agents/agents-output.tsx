import { signal, Text, View } from "nsh";
import { appData, setAppData } from "../../../../../../../packages/app-sdk/src/infra/app-data";
import { fsRead } from "../../../../../../../packages/app-sdk/src/infra/fs";
import { Modal } from "../../../../../../../packages/app-sdk/src/shared/modal";
import { addSpaceItem, spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { Btn, C, Col, Mono, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { useWin } from "../../../../../../../packages/app-sdk/src/infra/win";
import {
	type AgentAction,
	type JobState,
	jobOf,
	planOf,
	uid,
} from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Changes view — a real diff synthesized from the job's plan: every
// completed fs_write/doc_write action renders its actual content as `+`
// lines, fs_remove as `-`. Nothing is invented — empty plan, empty diff.
// ---------------------------------------------------------------------------

export interface DiffLine {
	sign: "+" | "-" | " ";
	text: string;
}

const DIFF_CAP = 60;

function pushContent(out: DiffLine[], content: string) {
	const lines = content.split("\n");
	for (const l of lines.slice(0, DIFF_CAP))
		out.push({ sign: "+", text: `+${l}` });
	if (lines.length > DIFF_CAP)
		out.push({ sign: " ", text: ` … ${lines.length - DIFF_CAP} more lines` });
}

export function diffFor(j: JobState, actions: AgentAction[]): DiffLine[] {
	const done =
		j.status === "done" ? actions.length : Math.min(j.step, actions.length);
	const out: DiffLine[] = [];
	for (let i = 0; i < done; i++) {
		const a = actions[i];
		if (a.type === "fs_write") {
			out.push({ sign: " ", text: `@@ write ${a.path} @@` });
			pushContent(out, a.content);
		} else if (a.type === "fs_remove") {
			out.push({ sign: "-", text: `-remove ${a.path}` });
		} else if (a.type === "doc_write") {
			out.push({
				sign: " ",
				text: `@@ doc ${a.title?.trim() || "untitled"} @@`,
			});
			pushContent(out, a.text);
		}
	}
	return out;
}

// Style factories — `C` getters must be read during render, not frozen at
// module load, so the chrome follows theme switches.
const card = () => ({
	backgroundColor: C.panel,
	borderRadius: 8,
	borderWidth: 1,
	borderColor: C.border,
	padding: 10,
	gap: 6,
});

const heading = () => ({
	fontSize: 10,
	fontWeight: "700" as const,
	letterSpacing: 0.8,
	color: C.dim,
});

const diffColor = (sign: string) =>
	sign === "+" ? C.ok : sign === "-" ? C.danger : C.dim;

/// Collapsible "Changes" section — a real diff built from the job plan's
/// completed fs_write/fs_remove/doc_write actions (see diffFor above).
export function JobDiff(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const job = jobOf(props.winId, props.space, props.itemId);
	const plan = planOf(props.winId, props.space, props.itemId);
	const open = signal(true);
	const lines = () => diffFor(job(), plan().actions);
	return (
		<Col style={card()}>
			<View
				onPress={() => open.set(!open())}
				style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
				hoverStyle={{ opacity: 0.8 }}
			>
				<Text style={{ fontSize: 9, color: C.dim }}>{open() ? "▾" : "▸"}</Text>
				<Text style={heading()}>CHANGES</Text>
				<Text style={{ fontSize: 10, color: C.dim }}>
					· {lines().length} lines
				</Text>
			</View>
			{open() ? (
				lines().length === 0 ? (
					<Text style={{ fontSize: 11, color: C.dim }}>
						Add fs_write / doc_write actions to the plan — completed writes show
						up here.
					</Text>
				) : (
					<Col style={{ gap: 1 }}>
						<Each of={lines()} key="index">
							{(l) => (
								<Mono size={10} color={diffColor(l().sign)}>
									{l().sign} {l().text}
								</Mono>
							)}
						</Each>
					</Col>
				)
			) : null}
		</Col>
	);
}

interface AssetRec {
	id: string;
	name: string;
	hue: number;
}

const HUES = [45, 200, 280, 340, 160, 20, 220, 300];
const hueOf = (name: string) =>
	HUES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];

/// Artifacts produced by the last finished run; "Send to Assets" mints a
/// new roll tab in the assets space and writes a stub asset record on it.
export function JobArtifacts(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const job = jobOf(w, s, i);
	const win = useWin();
	// Artifact preview — click Preview to fs.read the produced file into
	// a modal (text only; binary artifacts show the read error instead).
	const preview = signal<{ path: string; text: string; err: string } | null>(
		null,
	);
	const openPreview = async (path: string) => {
		preview.set({ path, text: "", err: "" });
		try {
			const r = await fsRead(win, path, 200_000);
			preview.set({
				path,
				text: r.content ?? "(empty file)",
				err: r.truncated ? "(truncated at 200KB)" : "",
			});
		} catch (e) {
			preview.set({
				path,
				text: "",
				err: e instanceof Error ? e.message : String(e),
			});
		}
	};
	const send = (name: string) => {
		addSpaceItem(w, "assets", () => name);
		const nid = spaceItems(w, "assets")().active;
		if (!nid) return;
		const roll = appData<AssetRec[]>(w, "assets", nid, "roll", [])();
		setAppData(w, "assets", nid, "roll", [
			...roll,
			{ id: uid(), name, hue: hueOf(name) },
		]);
	};
	if (job().status !== "done" || job().artifacts.length === 0) return null;
	return (
		<Col style={card()}>
			<Text style={heading()}>ARTIFACTS</Text>
			<Each of={job().artifacts} key="index">
				{(name) => (
					<Row style={{ alignItems: "center", gap: 8 }}>
						<Mono size={11} color={C.fg} flex={1}>
							{name()}
						</Mono>
						<Btn
							label="Preview"
							small
							onPress={() => void openPreview(name())}
						/>
						<Btn label="Send to Assets" small onPress={() => send(name())} />
					</Row>
				)}
			</Each>
			{preview() ? (
				<Modal onClose={() => preview.set(null)}>
					<Col
						style={{
							width: 520,
							maxHeight: 400,
							backgroundColor: C.panel,
							borderRadius: 12,
							borderWidth: 1,
							borderColor: C.border,
							padding: 12,
							gap: 6,
						}}
					>
						<Mono size={10} color={C.dim}>
							{preview()!.path}
							{preview()!.err ? ` — ${preview()!.err}` : ""}
						</Mono>
						<Col
							style={{
								backgroundColor: C.bg,
								borderRadius: 8,
								padding: 8,
								maxHeight: 300,
							}}
						>
							<Mono size={10} color={C.muted}>
								{preview()!.text || "(loading…)"}
							</Mono>
						</Col>
						<Row style={{ justifyContent: "flex-end" }}>
							<Btn label="Close" small onPress={() => preview.set(null)} />
						</Row>
					</Col>
				</Modal>
			) : null}
		</Col>
	);
}
