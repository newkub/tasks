import type { JobConfig, TriggerMode } from "../infra/agents-core";

// ---------------------------------------------------------------------------
// Trigger display helpers — pure functions shared by the list badge, the
// detail status row and the audit viewer. No Win, no side effects.
// ---------------------------------------------------------------------------

/// Per-mode glyph + label for badges and hints.
export const TRIGGER_INFO: Record<
	TriggerMode,
	{ icon: string; label: string }
> = {
	manual: { icon: "▶", label: "manual" },
	schedule: { icon: "↻", label: "schedule" },
	watch: { icon: "◉", label: "watch" },
	on_done: { icon: "→", label: "on_done" },
	webhook: { icon: "⇄", label: "webhook" },
};

/// Classify an audit `trigger` string ("schedule", "watch:x.zip",
/// "on_done:job-3", "manual", "manual:test") into its source kind.
export type TriggerKind =
	| "schedule"
	| "watch"
	| "on_done"
	| "webhook"
	| "manual";
export function triggerKind(t: string): TriggerKind {
	if (t.startsWith("schedule")) return "schedule";
	if (t.startsWith("watch")) return "watch";
	if (t.startsWith("on_done")) return "on_done";
	if (t.startsWith("webhook")) return "webhook";
	return "manual";
}

const DAY_MS = 86_400_000;

/// Next scheduled fire as epoch ms, or 0 when the mode has no clock
/// (manual/watch/on_done), the trigger is paused, or a schedule hasn't
/// armed its cursor yet (`lastFired === 0` — first tick arms it).
export function nextRunAt(cfg: JobConfig, now = Date.now()): number {
	if (cfg.paused || cfg.mode !== "schedule" || cfg.lastFired === 0) return 0;
	if (cfg.everyMin > 0) return cfg.lastFired + cfg.everyMin * 60_000;
	const m = /^(\d{1,2}):(\d{2})$/.exec(cfg.dailyAt.trim());
	if (!m) return 0;
	const d = new Date(now);
	const today = new Date(
		d.getFullYear(),
		d.getMonth(),
		d.getDate(),
		Number(m[1]),
		Number(m[2]),
	).getTime();
	// "Missed while away" fires on the next tick — report it as due now.
	if (now >= today && cfg.lastFired < today) return now;
	return today > cfg.lastFired ? today : today + DAY_MS;
}

/// Human label for the status row: "paused", "in 12m", "today 14:30",
/// "on fs change", … Falls back to a mode-appropriate phrase.
export function nextRunLabel(cfg: JobConfig, now = Date.now()): string {
	if (cfg.paused) return "paused";
	const t = nextRunAt(cfg, now);
	if (t === 0) {
		switch (cfg.mode) {
			case "schedule":
				return cfg.lastFired === 0 ? "arming on first tick" : "no schedule set";
			case "watch":
				return "on fs change";
			case "on_done":
				return cfg.after ? "after upstream job" : "pick an upstream job";
			case "webhook":
				return cfg.webhookUrl ? "polling for changes" : "set a URL to poll";
			default:
				return "manual only";
		}
	}
	const ms = t - now;
	if (ms <= 0) return "due now";
	if (cfg.everyMin > 0) return `in ${Math.max(1, Math.round(ms / 60_000))}m`;
	const d = new Date(t);
	const hhmm = d.toTimeString().slice(0, 5);
	return d.toDateString() === new Date(now).toDateString()
		? `today ${hhmm}`
		: `${d.toLocaleDateString()} ${hhmm}`;
}
