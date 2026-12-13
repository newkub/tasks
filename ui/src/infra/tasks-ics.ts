import { Clipboard } from "nsh";
import { notifyInfo } from "../../../../../packages/app-sdk/src/infra/notify";
import { isOverdue, type Task } from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// iCalendar export — due dates as a VCALENDAR blob on the clipboard, ready
// to paste into any calendar app. One VEVENT per dated task; overdue and
// priority ride along as DESCRIPTION/PRIORITY fields.
// ---------------------------------------------------------------------------

const DT = (iso: string) => iso.replace(/-/g, "");

const esc = (s: string) =>
	s
		.replace(/\\/g, "\\\\")
		.replace(/;/g, "\\;")
		.replace(/,/g, "\\,")
		.replace(/\n/g, "\\n");

/// Build the VCALENDAR text for tasks that carry a due date.
export function buildIcs(tasks: Task[], now = new Date()): string {
	const stamp = now
		.toISOString()
		.replace(/[-:]/g, "")
		.replace(/\.\d{3}/, "");
	const lines = [
		"BEGIN:VCALENDAR",
		"VERSION:2.0",
		"PRODID:-//Wrikka Desktop//Tasks//EN",
		"CALSCALE:GREGORIAN",
	];
	for (const t of tasks) {
		if (!t.due || t.archived) continue;
		const desc = [
			t.priority ? `priority:${t.priority}` : "",
			isOverdue(t) ? "overdue" : "",
			...(t.tags ?? []).map((g) => `#${g}`),
		].filter(Boolean);
		lines.push(
			"BEGIN:VEVENT",
			`UID:${t.id}@wrikka-tasks`,
			`DTSTAMP:${stamp}`,
			`DTSTART;VALUE=DATE:${DT(t.due)}`,
			`SUMMARY:${esc(t.text)}`,
			...(desc.length ? [`DESCRIPTION:${esc(desc.join(" · "))}`] : []),
			...(t.priority === "high" ? ["PRIORITY:1"] : []),
			"END:VEVENT",
		);
	}
	lines.push("END:VCALENDAR");
	return `${lines.join("\r\n")}\r\n`;
}

/// Copy the .ics payload for the current list to the clipboard.
export async function copyIcs(tasks: Task[]): Promise<number> {
	const dated = tasks.filter((t) => t.due && !t.archived).length;
	if (!dated) return 0;
	await Clipboard.writeText(buildIcs(tasks));
	notifyInfo(
		"ICS copied",
		`${dated} due date${dated === 1 ? "" : "s"} as iCalendar`,
	);
	return dated;
}
