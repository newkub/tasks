import {
	addDays,
	type Priority,
	type Repeat,
	todayStr,
} from "../../../../../packages/app-sdk/src/domain/tasks-types";

// ---------------------------------------------------------------------------
// NLP quick-add — parses "@name p1 tomorrow fix the build" style input into
// task fields. No deps; keyword + date-word matching only.
// ---------------------------------------------------------------------------

export interface ParsedAdd {
	text: string;
	due?: string;
	start?: string;
	priority?: Priority;
	assignees?: string[];
	tags?: string[];
	repeat?: Repeat;
}

const WEEKDAYS = [
	"sunday",
	"monday",
	"tuesday",
	"wednesday",
	"thursday",
	"friday",
	"saturday",
];

const PRIORITY_WORDS: [RegExp, Priority][] = [
	[/\b(urgent|asap|p0|critical)\b/i, "high"],
	[/\b(p1|high|important)\b/i, "high"],
	[/\b(p2|med|medium)\b/i, "med"],
	[/\b(p3|p4|low|minor|someday)\b/i, "low"],
];

function isoOf(d: Date): string {
	const p = (n: number) => `${n}`.padStart(2, "0");
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/// Next occurrence of weekday `target` (0=Sun). "next friday" lands at least
/// 2 days out? No — ClickUp treats weekday names as the upcoming one; keep
/// that, and "next <day>" forces the following week.
function weekdayDate(name: string, forceNext: boolean): string | undefined {
	const target = WEEKDAYS.findIndex((w) => w.startsWith(name.slice(0, 3)));
	if (target < 0) return undefined;
	const now = new Date();
	let delta = (target - now.getDay() + 7) % 7;
	if (delta === 0) delta = 7;
	if (forceNext) delta += 7;
	return isoOf(
		new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta),
	);
}

function parseDate(rest: string): { due?: string; rest: string } {
	let m = rest.match(/\b(\d{4}-\d{2}-\d{2})\b/);
	if (m) {
		return {
			due: m[1],
			rest: rest.replace(m[0], " ").replace(/\s+/g, " ").trim(),
		};
	}
	m = rest.match(/\bin (\d+) days?\b/i);
	if (m) {
		const n = Number(m[1]);
		return {
			due: addDays(todayStr(), n),
			rest: rest.replace(m[0], " ").replace(/\s+/g, " ").trim(),
		};
	}
	m = rest.match(/\bnext (sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i);
	if (m) {
		const due = weekdayDate(m[1]!, true);
		if (due)
			return {
				due,
				rest: rest.replace(m[0], " ").replace(/\s+/g, " ").trim(),
			};
	}
	if (/\btomorrow\b/i.test(rest)) {
		return {
			due: addDays(todayStr(), 1),
			rest: rest
				.replace(/\btomorrow\b/i, " ")
				.replace(/\s+/g, " ")
				.trim(),
		};
	}
	if (/\b(today|tonight)\b/i.test(rest)) {
		return {
			due: todayStr(),
			rest: rest
				.replace(/\b(today|tonight)\b/i, " ")
				.replace(/\s+/g, " ")
				.trim(),
		};
	}
	m = rest.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i);
	if (m) {
		const due = weekdayDate(m[1]!, false);
		if (due)
			return {
				due,
				rest: rest.replace(m[0], " ").replace(/\s+/g, " ").trim(),
			};
	}
	return { rest };
}

/// "from <date>" / "start <date>" — the Gantt start. Accepts ISO dates and
/// the same day-words parseDate knows (today/tomorrow/weekday names).
function parseStart(rest: string): { start?: string; rest: string } {
	const m = rest.match(
		/\b(?:from|start(?:ing)?)\s+(\d{4}-\d{2}-\d{2}|tomorrow|today|tonight|sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i,
	);
	if (!m) return { rest };
	const word = m[1]!.toLowerCase();
	let start: string | undefined;
	if (/^\d{4}-/.test(word)) start = word;
	else if (word === "tomorrow") start = addDays(todayStr(), 1);
	else if (word === "today" || word === "tonight") start = todayStr();
	else start = weekdayDate(word, false);
	if (!start) return { rest };
	return {
		start,
		rest: rest.replace(m[0], " ").replace(/\s+/g, " ").trim(),
	};
}

/// "every day" / "each week" / "every mon" — recurring words. Weekday
/// names and "week" map to weekly; "day"/"daily" map to daily.
function parseRepeat(rest: string): { repeat?: Repeat; rest: string } {
	const m = rest.match(
		/\b(?:every|each)\s+(daily|day|weekly|week|mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/i,
	);
	if (!m) return { rest };
	const w = m[1]!.toLowerCase();
	// day/daily → daily; week/weekly and weekday names → weekly.
	const repeat: Repeat = w === "day" || w === "daily" ? "daily" : "weekly";
	return {
		repeat,
		rest: rest.replace(m[0], " ").replace(/\s+/g, " ").trim(),
	};
}

/// "#tag" tokens — collected into `tags`, stripped from the title.
function parseTags(rest: string): { tags?: string[]; rest: string } {
	const tags = [...rest.matchAll(/#([A-Za-z0-9_-]+)/g)].map((m) =>
		m[1]!.toLowerCase(),
	);
	if (!tags.length) return { rest };
	return {
		tags: [...new Set(tags)],
		rest: rest
			.replace(/#[A-Za-z0-9_-]+/g, " ")
			.replace(/\s+/g, " ")
			.trim(),
	};
}

/// Parse quick-add input. Tokens consumed: `@name` assignees, `#tags`,
/// priority words, `every …` repeat, `from` start dates, date phrases.
/// Remaining text becomes the task title.
export function parseQuickAdd(input: string): ParsedAdd {
	const out: ParsedAdd = { text: "" };
	const assignees: string[] = [];
	let rest = ` ${input} `;

	// @mentions
	for (const m of rest.matchAll(/@([A-Za-z0-9_.-]+)/g)) {
		assignees.push(m[1]!);
	}
	if (assignees.length) {
		out.assignees = assignees;
		rest = rest.replace(/@[A-Za-z0-9_.-]+/g, " ");
	}

	// #tags
	const tg = parseTags(rest);
	if (tg.tags) out.tags = tg.tags;
	rest = tg.rest;

	// repeat ("every mon") — before dates so "every friday" doesn't parse
	// the weekday as a due date
	const rp = parseRepeat(rest);
	if (rp.repeat) out.repeat = rp.repeat;
	rest = rp.rest;

	// priority
	for (const [re, pri] of PRIORITY_WORDS) {
		if (re.test(rest)) {
			out.priority = pri;
			rest = rest.replace(re, " ");
			break;
		}
	}

	// start date ("from …") — consume before due so "from monday friday"
	// doesn't collide
	const s = parseStart(rest);
	if (s.start) out.start = s.start;
	rest = s.rest;

	// dates
	const d = parseDate(rest);
	if (d.due) out.due = d.due;
	rest = d.rest;

	out.text = rest.replace(/\s+/g, " ").trim();
	return out;
}
