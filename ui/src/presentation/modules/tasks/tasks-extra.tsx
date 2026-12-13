import type { Signal } from "nsh";
import { signal, View } from "nsh";
import { appData, setAppData } from "../../../../../../../packages/app-sdk/src/infra/app-data";
import type {
	FieldDef,
	Priority,
	SortKey,
	Task,
	TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { CsvPanel } from "./tasks-csv";
import { copyIcs } from "../../../infra/tasks-ics";
import { Pomodoro } from "./tasks-pomo";
import { PresetsPanel } from "./tasks-presets";
import { copyPrintHtml } from "../../../infra/tasks-print";
import { ReviewPanel } from "./tasks-review";
import { TaskTemplates } from "./tasks-saved";
import { pendingDelete, undoDelete } from "../../../infra/tasks-undo";
import { toggleVoice, voiceSupported } from "../../../infra/tasks-voice";

// ---------------------------------------------------------------------------
// TasksExtra — the second tools row plus its popovers: filter presets,
// CSV import, task templates, .ics/print export, auto-archive days,
// custom-field sort, mic dictation and the undo-delete chip. Kept out of
// tasks-toolbar.tsx for the 250-line cap; TasksApp renders it under the
// main toolbar.
// ---------------------------------------------------------------------------

const ARCHIVE_DAYS = [0, 7, 30, 90];

export function TasksExtra(props: {
	ctx: TaskCtx;
	/// Raw task list (for export/print — views get the filtered one).
	tasks: Signal<Task[]>;
	fieldDefs: Signal<FieldDef[]>;
	sortPref: Signal<SortKey>;
	query: Signal<string>;
	hideDone: Signal<boolean>;
	prioF: Signal<Priority | "all">;
	odOnly: Signal<boolean>;
	favOnly: Signal<boolean>;
	draft: Signal<string>;
}) {
	const { ctx } = props;
	const showPresets = signal(false);
	const showCsv = signal(false);
	const showTpls = signal(false);
	const showPomo = signal(false);
	const showReview = signal(false);
	const listening = signal(false);
	const archiveDays = appData<number>(
		ctx.winId,
		ctx.space,
		ctx.itemId,
		"archivedays",
		0,
	);

	// Custom-field sort cycler: manual base sorts → field:<key> per def.
	const fieldSort = () => {
		const cur = props.sortPref();
		const defs = props.fieldDefs();
		if (!defs.length) return;
		if (!cur.startsWith("field:")) {
			props.sortPref.set(`field:${defs[0]!.key}` as SortKey);
			return;
		}
		const i = defs.findIndex((d) => cur === `field:${d.key}`);
		const next = defs[(i + 1) % defs.length];
		props.sortPref.set(
			next ? (`field:${next.key}` as SortKey) : ("manual" as SortKey),
		);
	};

	const cycleArchive = () => {
		const i = ARCHIVE_DAYS.indexOf(archiveDays());
		const next = ARCHIVE_DAYS[(i + 1) % ARCHIVE_DAYS.length] ?? 0;
		setAppData(ctx.winId, ctx.space, ctx.itemId, "archivedays", next);
	};

	const openTasks = () => props.tasks().filter((t) => !t.archived);
	const micLabel = () =>
		!voiceSupported() ? "mic —" : listening() ? "◉ mic" : "mic";

	return (
		<>
			{showPresets() ? (
				<PresetsPanel
					ctx={ctx}
					query={props.query}
					hideDone={props.hideDone}
					prioF={props.prioF}
					odOnly={props.odOnly}
					favOnly={props.favOnly}
					onDone={() => showPresets.set(false)}
				/>
			) : null}
			{showCsv() ? (
				<CsvPanel ctx={ctx} onDone={() => showCsv.set(false)} />
			) : null}
			{showTpls() ? (
				<TaskTemplates
					winId={ctx.winId}
					space={ctx.space}
					itemId={ctx.itemId}
					draft={props.draft}
					onDone={() => showTpls.set(false)}
				/>
			) : null}
			{showPomo() ? (
				<View style={{ marginHorizontal: 12, marginBottom: 8 }}>
					<Pomodoro />
				</View>
			) : null}
			{showReview() ? (
				<ReviewPanel
					ctx={ctx}
					tasks={props.tasks}
					onDone={() => showReview.set(false)}
				/>
			) : null}
			<Row
				gap={6}
				wrap
				style={{
					paddingHorizontal: 12,
					paddingBottom: 8,
					alignItems: "center",
				}}
			>
				{pendingDelete() ? (
					<Tool label="↩ undo delete" onPress={undoDelete} />
				) : null}
				<Tool
					label="presets"
					active={showPresets()}
					onPress={() => showPresets.set(!showPresets())}
				/>
				<Tool
					label="tpls"
					active={showTpls()}
					onPress={() => showTpls.set(!showTpls())}
				/>
				<Tool
					label="pomo"
					active={showPomo()}
					onPress={() => showPomo.set(!showPomo())}
				/>
				<Tool
					label="review"
					active={showReview()}
					onPress={() => showReview.set(!showReview())}
				/>
				<Tool
					label="csv"
					active={showCsv()}
					onPress={() => showCsv.set(!showCsv())}
				/>
				<Tool label="ics" onPress={() => void copyIcs(openTasks())} />
				<Tool label="print" onPress={() => void copyPrintHtml(openTasks())} />
				<Tool label={`sort∿ ${props.sortPref()}`} onPress={fieldSort} />
				<Tool
					label={`archive: ${archiveDays() ? `${archiveDays()}d` : "off"}`}
					onPress={cycleArchive}
				/>
				<Tool
					label={micLabel()}
					active={listening()}
					onPress={() => {
						if (!voiceSupported()) return;
						toggleVoice(`${ctx.winId}:${ctx.itemId}`, props.draft, listening);
					}}
				/>
			</Row>
		</>
	);
}
