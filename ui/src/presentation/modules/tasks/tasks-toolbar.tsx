import type { Signal } from "nsh";
import { Text, View } from "nsh";
import { setAppData } from "../../../../../../../packages/app-sdk/src/infra/app-data";
import type {
	GroupKey,
	Priority,
	SortKey,
	ViewMode,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { ProgressRing } from "./tasks-ring";

// ---------------------------------------------------------------------------
// Tasks toolbar — progress bar + view/group/sort/status/fields toggles,
// the filter row and the quick-add row. Extracted from TasksApp.tsx for
// the 250-line cap; all state lives in the parent and arrives as signals.
// ---------------------------------------------------------------------------

const NEXT_SORT: Record<string, SortKey> = {
	manual: "alpha",
	alpha: "due",
	due: "prio",
	prio: "manual",
};

const PRIORITY_FILTERS: (Priority | "all")[] = ["all", "high", "med", "low"];
const GROUPS: GroupKey[] = ["none", "priority", "due", "status", "folder"];
const VIEWS: ViewMode[] = [
	"list",
	"board",
	"calendar",
	"table",
	"workload",
	"gantt",
	"dashboard",
	"myday",
	"archive",
	"matrix",
	"inbox",
	"focus",
	"agents",
];

export interface ToolbarProps {
	winId: string;
	space: string;
	itemId: string;
	done: () => number;
	total: () => number;
	pct: () => number;
	ptsLabel: () => string;
	viewPref: Signal<ViewMode>;
	groupPref: Signal<GroupKey>;
	sortPref: Signal<SortKey>;
	query: Signal<string>;
	hideDone: Signal<boolean>;
	prioF: Signal<Priority | "all">;
	odOnly: Signal<boolean>;
	favOnly: Signal<boolean>;
	selectMode: Signal<boolean>;
	sel: Signal<string[]>;
	draft: Signal<string>;
	add: () => void;
	showChart: Signal<boolean>;
	showStatuses: Signal<boolean>;
	showFields: Signal<boolean>;
}

export function TasksToolbar(p: ToolbarProps) {
	const pref = (key: string, v: unknown) =>
		setAppData(p.winId, p.space, p.itemId, key, v);
	return (
		<>
			<Row style={{ padding: 12, gap: 8, alignItems: "center" }} wrap>
				<View style={{ flex: 1, minWidth: 120 }}>
					<View
						style={{
							height: 4,
							borderRadius: 2,
							backgroundColor: C.elevated,
							overflow: "hidden",
						}}
					>
						<View
							style={{
								height: 4,
								width: `${p.pct()}%`,
								backgroundColor: C.ok,
							}}
						/>
					</View>
				</View>
				<ProgressRing pct={p.pct} size={26} />
				<Text style={{ fontSize: 11, color: C.dim }}>
					{p.done()}/{p.total()} · {p.pct()}% · {p.ptsLabel()}
				</Text>
				{VIEWS.map((v) => (
					<Tool
						label={v}
						active={p.viewPref() === v}
						onPress={() => pref("viewpref", v)}
					/>
				))}
				<Tool
					label={`group: ${p.groupPref()}`}
					onPress={() =>
						pref(
							"grouppref",
							GROUPS[(GROUPS.indexOf(p.groupPref()) + 1) % GROUPS.length],
						)
					}
				/>
				<Tool
					label={`sort: ${p.sortPref()}`}
					onPress={() =>
						// `field:<key>` sorts cycle back to manual (TasksExtra
						// owns the field cycler itself).
						pref(
							"sortpref",
							p.sortPref().startsWith("field:")
								? "manual"
								: (NEXT_SORT[p.sortPref()] ?? "manual"),
						)
					}
				/>
				<Tool
					label="statuses"
					active={p.showStatuses()}
					onPress={() => p.showStatuses.set(!p.showStatuses())}
				/>
				<Tool
					label="fields"
					active={p.showFields()}
					onPress={() => p.showFields.set(!p.showFields())}
				/>
				<Tool
					label="burndown"
					active={p.showChart()}
					onPress={() => p.showChart.set(!p.showChart())}
				/>
			</Row>
			<Row style={{ paddingHorizontal: 12, gap: 6 }} wrap>
				<View style={{ flex: 1, minWidth: 120 }}>
					<Plain
						flex={1}
						value={p.query}
						onChange={(v) => p.query.set(v)}
						placeholder="Filter… is:overdue due:week #tag @me"
					/>
				</View>
				<Tool
					label="hide done"
					active={p.hideDone()}
					onPress={() => p.hideDone.set(!p.hideDone())}
				/>
				<Tool
					label={`pri: ${p.prioF()}`}
					onPress={() =>
						p.prioF.set(
							PRIORITY_FILTERS[
								(PRIORITY_FILTERS.indexOf(p.prioF()) + 1) %
									PRIORITY_FILTERS.length
							],
						)
					}
				/>
				<Tool
					label="overdue"
					active={p.odOnly()}
					onPress={() => p.odOnly.set(!p.odOnly())}
				/>
				<Tool
					label="★ favs"
					active={p.favOnly()}
					onPress={() => p.favOnly.set(!p.favOnly())}
				/>
				<Tool
					label="select"
					active={p.selectMode()}
					onPress={() => {
						p.selectMode.set(!p.selectMode());
						if (p.selectMode()) p.sel.set([]);
					}}
				/>
			</Row>
			<Row style={{ paddingHorizontal: 12, gap: 8 }}>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Plain
						flex={1}
						value={p.draft}
						onChange={(v) => p.draft.set(v)}
						onSubmit={p.add}
						placeholder="Add a task… (@name p1 tomorrow · from mon)"
					/>
				</View>
				<Btn label="Add" primary onPress={p.add} />
			</Row>
		</>
	);
}
