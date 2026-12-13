import type { Signal } from "nsh";
import { signal, Text, View } from "nsh";
import { appData, setAppData } from "../../../../../../../packages/app-sdk/src/infra/app-data";
import { uid } from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Task templates — named quick-add snippets persisted per list under the
// "tpls" app-data key. Typing "/name" in quick-add inserts the template's
// text (parsed by the same NLP as typed input). This panel manages the
// set; rendered from the TasksExtra tools row.
// ---------------------------------------------------------------------------

export interface TaskTpl {
	id: string;
	name: string;
	text: string;
}

/// "/name" lookup — returns the template text or "" when no match.
export function tplLookup(
	winId: string,
	space: string,
	itemId: string,
	input: string,
): string {
	const m = input.trim().match(/^\/([A-Za-z0-9_-]+)\s*$/);
	if (!m) return "";
	const tpls = appData<TaskTpl[]>(winId, space, itemId, "tpls", [])();
	const hit = tpls.find((t) => t.name.toLowerCase() === m[1]!.toLowerCase());
	return hit?.text ?? "";
}

export function TaskTemplates(props: {
	winId: string;
	space: string;
	itemId: string;
	draft: Signal<string>;
	onDone: () => void;
}) {
	const { winId, space, itemId, draft } = props;
	const tpls = appData<TaskTpl[]>(winId, space, itemId, "tpls", []);
	const nameDraft = signal("");
	const textDraft = signal("");
	const persist = (next: TaskTpl[]) =>
		setAppData(winId, space, itemId, "tpls", next);
	const add = () => {
		const name = nameDraft().trim();
		const text = textDraft().trim();
		if (!name || !text) return;
		persist([...tpls(), { id: uid(), name, text }]);
		nameDraft.set("");
		textDraft.set("");
	};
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
				TASK TEMPLATES — type /name in quick-add to insert
			</Text>
			{tpls().map((t) => (
				<Row gap={6}>
					<Text style={{ fontSize: 11, color: C.fg, width: 90 }}>
						/{t.name}
					</Text>
					<Text
						style={{
							flex: 1,
							minWidth: 0,
							fontSize: 10,
							color: C.muted,
							numberOfLines: 1,
						}}
					>
						{t.text}
					</Text>
					<Tool label="use" onPress={() => draft.set(`/${t.name}`)} />
					<Tool
						label="×"
						onPress={() => persist(tpls().filter((x) => x.id !== t.id))}
					/>
				</Row>
			))}
			<Row gap={6} wrap>
				<View style={{ width: 90 }}>
					<Plain
						flex={1}
						value={nameDraft}
						onChange={(v) => nameDraft.set(v)}
						placeholder="name"
					/>
				</View>
				<View style={{ flex: 1, minWidth: 140 }}>
					<Plain
						flex={1}
						value={textDraft}
						onChange={(v) => textDraft.set(v)}
						onSubmit={add}
						placeholder="template text (@who p1 tomorrow #tag)…"
					/>
				</View>
				<Btn label="+ tpl" small onPress={add} />
				<Btn label="Close" small onPress={props.onDone} />
			</Row>
		</Col>
	);
}
