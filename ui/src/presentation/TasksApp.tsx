import { effect, signal, View } from "nsh";
import { appData, setAppData } from "../../../../../packages/app-sdk/src/infra/app-data";
import {
	type BurndownDay,
	DEFAULT_STATUSES,
	type FieldDef,
	type GroupKey,
	newTask,
	type Priority,
	type SortKey,
	type StatusDef,
	setTasks,
	type Task,
	type TaskCtx,
	todayStr,
	type ViewMode,
} from "../../../../../packages/app-sdk/src/domain/tasks-types";
import { Col } from "../../../../../packages/app-sdk/src/shared/ui";
// First-run task seeding (`seedTasks`) stays shell-side: the host wrapper
// in apps/desktop/src/modules/apps/TasksApp.tsx calls it before mounting
// this component, since demo-seed/demo-data are shared across app spaces.
import { TasksBody } from "./modules/tasks/tasks-body";
import { BulkBar } from "./modules/tasks/tasks-bulk";
import { TasksExtra } from "./modules/tasks/tasks-extra";
import { filterTasks, sortTasks } from "../domain/tasks-filter";
import { noteUiTask, tasksHotkey, tasksLifecycle } from "../infra/tasks-lifecycle";
import { needsNorm, normTask } from "../domain/tasks-norm";
import { parseQuickAdd } from "../domain/tasks-parse";
import { RepoBar } from "./modules/tasks/tasks-repo";
import { tplLookup } from "./modules/tasks/tasks-saved";
import { TasksToolbar } from "./modules/tasks/tasks-toolbar";

/// Tasks space — per-item task list with ClickUp-style status sets, folders,
/// assignees/watchers, dependencies, time tracking, typed custom fields,
/// favorites, reminders, bulk edit and NLP quick-add. Everything persists
/// in the prefs blob via `app-data`.
export function TasksApp(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId, space, itemId } = props;
	const raw = appData<Task[]>(winId, space, itemId, "tasks", []);
	const statuses = appData<StatusDef[]>(
		winId,
		space,
		itemId,
		"statuses",
		DEFAULT_STATUSES,
	);
	const fieldDefs = appData<FieldDef[]>(winId, space, itemId, "fielddefs", []);
	const folderSets = appData<Record<string, StatusDef[]>>(
		winId,
		space,
		itemId,
		"foldersets",
		{},
	);
	const ctx: TaskCtx = {
		winId,
		space,
		itemId,
		tasks: raw,
		statuses,
		fieldDefs,
		folderSets,
	};
	const burndown = appData<BurndownDay[]>(winId, space, itemId, "burndown", []);
	const sortPref = appData<SortKey>(winId, space, itemId, "sortpref", "manual");
	const viewPref = appData<ViewMode>(winId, space, itemId, "viewpref", "list");
	const groupPref = appData<GroupKey>(
		winId,
		space,
		itemId,
		"grouppref",
		"none",
	);

	// One-time defensive migration of legacy/partial rows.
	effect(() => {
		const list = raw();
		if (list.some((t) => needsNorm(t))) setTasks(ctx, list.map(normTask));
	});

	// Burndown: append today's snapshot once per day while the list is open.
	effect(() => {
		const list = raw();
		const days = burndown();
		const today = todayStr();
		if (days[days.length - 1]?.date === today) return;
		setAppData(winId, space, itemId, "burndown", [
			...days,
			{
				date: today,
				total: list.length,
				done: list.filter((t) => t.done).length,
			},
		]);
	});

	// Lifecycle: auto-archive, reminders, standup digest, creation watcher.
	tasksLifecycle(ctx, raw);

	const draft = signal("");
	const query = signal("");
	const hideDone = signal(false);
	const prioF = signal<Priority | "all">("all");
	const odOnly = signal(false);
	const favOnly = signal(false);
	const selectMode = signal(false);
	const sel = signal<string[]>([]);
	const showChart = signal(false);
	const showStatuses = signal(false);
	const showFields = signal(false);

	const add = () => {
		let input = draft().trim();
		if (!input) return;
		// "/name" quick-add template — expand to the template's text first.
		const tpl = tplLookup(winId, space, itemId, input);
		if (tpl) input = tpl;
		const p = parseQuickAdd(input);
		const t: Task = {
			...newTask(p.text || input),
			due: p.due,
			start: p.start,
			priority: p.priority,
			assignees: p.assignees,
			tags: p.tags,
			repeat: p.repeat,
			// Capturing from the inbox view flags the task for triage.
			inbox: viewPref() === "inbox" ? true : undefined,
		};
		noteUiTask(t.id);
		setTasks(ctx, [...raw(), t]);
		draft.set("");
	};

	/// Hotkeys — "n" adds the draft, "x" completes the selection.
	const onKey = tasksHotkey(ctx, raw, sel, add);

	const done = () => raw().filter((t) => t.done).length;
	const total = () => raw().length;
	const pct = () => (total() ? Math.round((done() / total()) * 100) : 0);
	const ptsLabel = () => {
		const ptsAll = raw().reduce((a, t) => a + (t.points ?? 0), 0);
		const ptsDone = raw().reduce(
			(a, t) => a + (t.done ? (t.points ?? 0) : 0),
			0,
		);
		return `${ptsDone}/${ptsAll} pts`;
	};

	const visible = () =>
		sortTasks(
			filterTasks(raw(), {
				q: query(),
				hideDone: hideDone(),
				prio: prioF(),
				overdue: odOnly(),
				favOnly: favOnly(),
			}),
			sortPref(),
		);

	const selProp = () => (selectMode() ? sel : undefined);

	/// What the views render: archive mode lists archived tasks; every
	/// other mode hides them. "myday" narrows to open tasks due today or
	/// overdue (ClickUp My Day-lite).
	const shown = () => {
		const v = viewPref();
		if (v === "archive") return raw().filter((t) => t.archived);
		// Inbox items stay out of every normal view until processed.
		if (v === "inbox") return visible().filter((t) => t.inbox && !t.archived);
		const base = visible().filter((t) => !t.archived && !t.inbox);
		if (v === "myday") {
			const today = todayStr();
			return base.filter(
				(t) => !t.done && t.due !== undefined && t.due <= today,
			);
		}
		return base;
	};

	return (
		<View
			captureKeys={["n", "x", "d", "f"]}
			onKeyDown={onKey}
			style={{ flex: 1, minHeight: 0 }}
		>
			<Col style={{ flex: 1, minHeight: 0 }}>
				<TasksToolbar
					winId={winId}
					space={space}
					itemId={itemId}
					done={done}
					total={total}
					pct={pct}
					ptsLabel={ptsLabel}
					viewPref={viewPref}
					groupPref={groupPref}
					sortPref={sortPref}
					query={query}
					hideDone={hideDone}
					prioF={prioF}
					odOnly={odOnly}
					favOnly={favOnly}
					selectMode={selectMode}
					sel={sel}
					draft={draft}
					add={add}
					showChart={showChart}
					showStatuses={showStatuses}
					showFields={showFields}
				/>
				<RepoBar winId={winId} space={space} itemId={itemId} />
				<BulkBar ctx={ctx} sel={sel} />
				<TasksExtra
					ctx={ctx}
					tasks={raw}
					fieldDefs={fieldDefs}
					sortPref={sortPref}
					query={query}
					hideDone={hideDone}
					prioF={prioF}
					odOnly={odOnly}
					favOnly={favOnly}
					draft={draft}
				/>
				<TasksBody
					ctx={ctx}
					viewPref={viewPref}
					groupPref={groupPref}
					sel={selProp()}
					showStatuses={showStatuses}
					showFields={showFields}
					showChart={showChart}
					burndown={burndown}
					shown={shown}
				/>
			</Col>
		</View>
	);
}
