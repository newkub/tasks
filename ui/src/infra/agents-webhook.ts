import { type NetResult, netFetch } from "../../../../../packages/app-sdk/src/infra/net";
import { spaceItems } from "../../../../../packages/app-sdk/src/infra/space-items";
import type { Win } from "../../../../../packages/app-sdk/src/infra/win";
import { configOf } from "./agents-core";
import { fireJob, logLine } from "./agents-triggers";

// ---------------------------------------------------------------------------
// Webhook trigger — this runtime has no inbound HTTP server, so "webhook"
// mode is a poller: every engine tick checks each webhook-mode job's URL
// via net.fetch and fires the job when the body changes. Per-job state
// (last body fingerprint + last poll/error) lives in the module-level
// `seen` map — the first successful poll only arms the fingerprint so a
// configured job doesn't fire on app boot. Polls are throttled to
// POLL_MS per job; fetch errors log once per distinct message.
// ---------------------------------------------------------------------------

const POLL_MS = 30_000;
const FETCH_CAP = 64_000;

interface HookState {
	/// Fingerprint of the last seen body ("" = armed, nothing fetched yet).
	hash: string;
	lastPoll: number;
	lastErr: string;
}

const seen = new Map<string, HookState>();

/// Cheap change fingerprint — length plus a 32-bit FNV-1a-ish hash, so
/// equal bodies compare equal without storing the whole payload.
function fingerprint(text: string): string {
	let h = 0x811c9dc5;
	for (let n = 0; n < text.length; n++) {
		h ^= text.charCodeAt(n);
		h = Math.imul(h, 0x01000193);
	}
	return `${text.length}:${(h >>> 0).toString(36)}`;
}

/// One engine tick: poll due webhook jobs in this space and fire on
/// content change. Called from agents-engine's tick() — failures are
/// per-job and never break the schedule/watch pass.
export async function webhookTick(win: Win, winId: string, space: string) {
	const items = spaceItems(winId, space)().items;
	const now = Date.now();
	for (const it of items) {
		const cfg = configOf(winId, space, it.id)();
		if (cfg.mode !== "webhook" || !cfg.webhookUrl?.trim() || cfg.paused)
			continue;
		const key = `${winId}:${space}:${it.id}`;
		let st = seen.get(key);
		if (!st) {
			st = { hash: "", lastPoll: 0, lastErr: "" };
			seen.set(key, st);
		}
		if (now - st.lastPoll < POLL_MS) continue;
		st.lastPoll = now;
		const r: NetResult = await netFetch(
			win,
			cfg.webhookUrl.trim(),
			FETCH_CAP,
		).catch(
			(e): NetResult => ({ error: e instanceof Error ? e.message : String(e) }),
		);
		if (r.error) {
			if (r.error !== st.lastErr) {
				st.lastErr = r.error;
				logLine(winId, space, it.id, `webhook poll failed: ${r.error}`);
			}
			continue;
		}
		st.lastErr = "";
		const hash = fingerprint(r.text ?? "");
		if (st.hash === "") {
			// First sight arms the fingerprint — no fire on boot/config.
			st.hash = hash;
			continue;
		}
		if (hash === st.hash) continue;
		st.hash = hash;
		fireJob(win, winId, space, it.id, "webhook");
	}
}
