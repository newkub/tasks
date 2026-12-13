import { Clipboard } from "nsh";
import { notifyInfo } from "../../../../../packages/app-sdk/src/infra/notify";
import {
	isOverdue,
	priColor,
	type Task,
	todayStr,
} from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// Print list — renders the visible tasks as a standalone HTML document with
// a print stylesheet and copies it to the clipboard; paste into a browser
// (or any HTML-aware app) and print. Honors done/priority/due/tags.
// ---------------------------------------------------------------------------

const esc = (s: string) =>
	s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");

const CSS = `
body{font-family:system-ui,sans-serif;max-width:720px;margin:32px auto;padding:0 20px;color:#1c2330}
h1{font-size:22px;border-bottom:2px solid #e3e6ec;padding-bottom:8px}
.meta{font-size:12px;color:#5a6472;margin-bottom:16px}
ul{list-style:none;padding:0;margin:0}
li{padding:7px 4px;border-bottom:1px solid #eef0f4;font-size:13px;display:flex;gap:8px;align-items:baseline}
.done{text-decoration:line-through;color:#98a0ae}
.due{font-size:11px;color:#5a6472;white-space:nowrap}
.over{color:#d64545;font-weight:600}
.tag{font-size:10px;color:#4a7dff}
.pri{font-size:10px}
.foot{margin-top:20px;font-size:11px;color:#98a0ae}
@media print{body{max-width:none;margin:0}.foot{display:none}}
`;

/// Standalone printable HTML for the given (already filtered) tasks.
export function printHtml(tasks: Task[], title = "Tasks"): string {
	const rows = tasks
		.map((t) => {
			const due = t.due
				? `<span class="due${isOverdue(t) ? " over" : ""}">${isOverdue(t) ? "!" : ""}${esc(t.due)}</span>`
				: "";
			const pri = t.priority
				? `<span class="pri" style="color:${priColor(t.priority)}">${t.priority}●</span>`
				: "";
			const tags = (t.tags ?? [])
				.map((g) => `<span class="tag">#${esc(g)}</span>`)
				.join(" ");
			return `<li class="${t.done ? "done" : ""}"><span>${t.done ? "☑" : "☐"}</span><span style="flex:1">${esc(t.text)} ${tags}</span>${pri}${due}</li>`;
		})
		.join("\n");
	const open = tasks.filter((t) => !t.done).length;
	return `<!doctype html>\n<html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>\n<h1>${esc(title)}</h1>\n<p class="meta">${tasks.length} tasks · ${open} open · printed ${esc(todayStr())}</p>\n<ul>\n${rows}\n</ul>\n<p class="foot">Printed from Wrikka Desktop Tasks</p>\n</body></html>`;
}

/// Copy the print-ready HTML to the clipboard and confirm via notify.
export async function copyPrintHtml(tasks: Task[]): Promise<void> {
	if (!tasks.length) {
		notifyInfo("Print", "No tasks to print.");
		return;
	}
	await Clipboard.writeText(printHtml(tasks));
	notifyInfo("Print HTML copied", "Paste into a browser and print.");
}
