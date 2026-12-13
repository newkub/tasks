import { aiComplete } from "../../../../../packages/app-sdk/src/infra/ai";
import type { Win } from "../../../../../packages/app-sdk/src/infra/win";

// ---------------------------------------------------------------------------
// Agent health check — a cheapest-possible ai.complete round-trip
// (max_tokens 1) so a dead/misconfigured endpoint surfaces before a run
// burns through a whole plan. Result is cached for CACHE_MS so spamming
// the button doesn't hammer the provider.
// ---------------------------------------------------------------------------

const CACHE_MS = 60_000;

interface Ping {
	at: number;
	ok: boolean;
	msg: string;
}

let last: Ping | null = null;

/// Ping the configured AI endpoint. Returns a one-line status; never
/// throws (provider errors come back as `error` on the result).
export async function pingAi(win: Win): Promise<Ping> {
	if (last && Date.now() - last.at < CACHE_MS) return last;
	const r = await aiComplete(win, {
		messages: [{ role: "user", content: "ping" }],
		max_tokens: 1,
	}).catch((e) => ({
		error: e instanceof Error ? e.message : String(e),
	}));
	last = r.error
		? { at: Date.now(), ok: false, msg: r.error }
		: { at: Date.now(), ok: true, msg: "endpoint ok" };
	return last;
}

/// Force a fresh ping (the cache only covers repeat presses).
export function pingAiFresh(win: Win): Promise<Ping> {
	last = null;
	return pingAi(win);
}
