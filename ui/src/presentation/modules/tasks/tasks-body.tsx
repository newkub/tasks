import type { Signal } from "nsh";
import type {
	BurndownDay,
	GroupKey,
	Task,
	TaskCtx,
	ViewMode,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { TasksAgents } from "./tasks-agents";
import { ArchivedView } from "./tasks-archive";
import { BoardView } from "./tasks-board";
import { CalendarView } from "./tasks-calendar";
import { Burndown } from "./tasks-chart";
import { DashboardView } from "./tasks-dashboard";
import { FieldDefsEditor } from "./tasks-fields";
import { FocusView } from "./tasks-focus";
import { GanttView } from "./tasks-gantt";
import { InboxView } from "./tasks-inbox";
import { TaskList } from "./tasks-list";
import { MatrixView } from "./tasks-matrix";
import { StatusEditor } from "./tasks-statuses";
import { TableView } from "./tasks-table";
import { WorkloadView } from "./tasks-workload";

// ---------------------------------------------------------------------------
// Tasks body — the view-mode switch plus the status/field/burndown panels.
// Extracted from TasksApp.tsx for the 250-line cap; all state stays in the
// parent and arrives as props.
// ---------------------------------------------------------------------------

export function TasksBody(props: {
	ctx: TaskCtx;
	viewPref: Signal<ViewMode>;
	groupPref: Signal<GroupKey>;
	sel?: Signal<string[]>;
	showStatuses: Signal<boolean>;
	showFields: Signal<boolean>;
	showChart: Signal<boolean>;
	burndown: Signal<BurndownDay[]>;
	/// Already filtered/sorted/archived-aware task list for the views.
	shown: () => Task[];
}) {
	const { ctx } = props;
	return (
		<>
			{props.showStatuses() ? <StatusEditor ctx={ctx} /> : null}
			{props.showFields() ? <FieldDefsEditor ctx={ctx} /> : null}
			{props.showChart() ? <Burndown days={props.burndown} /> : null}
			{props.viewPref() === "agents" ? (
				<TasksAgents winId={props.ctx.winId} />
			) : props.viewPref() === "board" ? (
				<BoardView ctx={ctx} tasks={props.shown} />
			) : props.viewPref() === "calendar" ? (
				<CalendarView ctx={ctx} tasks={props.shown} />
			) : props.viewPref() === "table" ? (
				<TableView ctx={ctx} tasks={props.shown} sel={props.sel} />
			) : props.viewPref() === "workload" ? (
				<WorkloadView ctx={ctx} tasks={props.shown} />
			) : props.viewPref() === "gantt" ? (
				<GanttView ctx={ctx} tasks={props.shown} />
			) : props.viewPref() === "dashboard" ? (
				<DashboardView ctx={ctx} tasks={props.shown} />
			) : props.viewPref() === "archive" ? (
				<ArchivedView ctx={ctx} tasks={props.shown} />
			) : props.viewPref() === "matrix" ? (
				<MatrixView ctx={ctx} tasks={props.shown} />
			) : props.viewPref() === "inbox" ? (
				<InboxView ctx={ctx} tasks={props.shown} />
			) : props.viewPref() === "focus" ? (
				<FocusView ctx={ctx} tasks={props.shown} />
			) : (
				<TaskList
					ctx={ctx}
					tasks={props.shown}
					group={props.groupPref}
					sel={props.sel}
				/>
			)}
		</>
	);
}
