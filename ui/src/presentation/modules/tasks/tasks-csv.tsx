import { signal, Text, View } from "nsh";
import {
	type Priority,
	setTasks,
	type Task,
	type TaskCtx,
	uid,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Plain, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// CSV importer — paste "text,due,priority,folder,assignee" rows into the
// multiline box; each line becomes a task (due must be YYYY-MM-DD,
// priority high|med|low, assignee comma-separated → first name only is
// kept per cell). Rendered from the TasksExtra tools row.
// ---------------------------------------------------------------------------

interface CsvRow {
	text: string;
	due?: string;
	priority?: Priority;
	folder?: string;
	assignee?: string;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const PRIS: Priority[] = ["high", "med", "low"];

/// Parse pasted CSV. First line is a header when it contains "text" or
/// "title" (case-insensitive); otherwise every line is data. Columns are
/// positional: text, due, priority, folder, assignee — extras ignored.
export function parseCsv(input: string): CsvRow[] {
	const lines = input
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter(Boolean);
	if (!lines.length) return [];
	const rows = lines;
	const first = rows[0]!.toLowerCase();
	const start = /text|title|task|name/.test(first) ? 1 : 0;
	const out: CsvRow[] = [];
	for (const line of rows.slice(start)) {
		// Minimal CSV: split on commas not inside quotes.
		const cells: string[] = [];
		let cur = "";
		let q = false;
		for (const ch of line) {
			if (ch === '"') q = !q;
			else if (ch === "," && !q) {
				cells.push(cur.trim());
				cur = "";
			} else cur += ch;
		}
		cells.push(cur.trim());
		const text = cells[0] ?? "";
		if (!text) continue;
		const due = cells[1] && ISO.test(cells[1]) ? cells[1] : undefined;
		const pri = PRIS.find((p) => p === cells[2]?.toLowerCase());
		const folder = cells[3] || undefined;
		const assignee = cells[4] || undefined;
		out.push({ text, due, priority: pri, folder, assignee });
	}
	return out;
}

export function CsvPanel(props: { ctx: TaskCtx; onDone: () => void }) {
	const { ctx } = props;
	const draft = signal("");
	const result = signal("");
	const importRows = () => {
		const rows = parseCsv(draft());
		if (!rows.length) {
			result.set("Nothing to import — one task per line.");
			return;
		}
		const tasks: Task[] = rows.map((r) => ({
			id: uid(),
			text: r.text,
			done: false,
			due: r.due,
			priority: r.priority,
			folder: r.folder,
			assignees: r.assignee ? [r.assignee] : undefined,
		}));
		setTasks(ctx, [...ctx.tasks(), ...tasks]);
		result.set(
			`Imported ${tasks.length} task${tasks.length === 1 ? "" : "s"}.`,
		);
		draft.set("");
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
				CSV IMPORT — text,due,priority,folder,assignee (one per line)
			</Text>
			<View style={{ maxHeight: 140 }}>
				<Plain
					multiline
					height={120}
					flex={1}
					value={draft}
					onChange={(v) => draft.set(v)}
					placeholder={"Write tests,2026-01-30,high,QA,ana\nShip it"}
				/>
			</View>
			<Row gap={6}>
				<Btn label="Import" primary small onPress={importRows} />
				<Btn label="Close" small onPress={props.onDone} />
				{result() ? (
					<Text style={{ fontSize: 10, color: C.muted }}>{result()}</Text>
				) : null}
			</Row>
		</Col>
	);
}
