import { signal, View } from "nsh";
import { Btn, C, Hint, Mono, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { winState } from "../../../../../../../packages/app-sdk/src/infra/win";
import { configOf, type JobConfig, runsOf, setConfig } from "../../../infra/agents-core";
import { pingAiFresh } from "../../../infra/agents-health";
import { nextRunLabel, TRIGGER_INFO } from "../../../domain/agents-trigger-meta";
import { fireJob, testFire } from "../../../infra/agents-triggers";

// ---------------------------------------------------------------------------
// Trigger status row — next scheduled fire, last audit result, and the
// pause/resume + dry-run + fire-now controls for one job. Lives at the
// bottom of the Trigger card for every mode (manual included, so the
// last-run info is always visible).
// ---------------------------------------------------------------------------

const fmtTs = (ts: number) => new Date(ts).toLocaleString();

export function TriggerStatus(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const cfg = configOf(w, s, i);
	const patch = (p: Partial<JobConfig>) =>
		setConfig(w, s, i, { ...cfg(), ...p });
	const win = winState(w);
	const last = () => runsOf(w, s, i)()[0];
	const lastText = () => {
		const r = last();
		return r ? `${fmtTs(r.ts)} · ${r.status} · ${r.trigger}` : "never";
	};
	// Health check — cheapest ai.complete round-trip; result shows inline.
	const ping = signal<{ ok: boolean; msg: string } | null>(null);
	const pinging = signal(false);
	const doPing = async () => {
		if (pinging()) return;
		pinging.set(true);
		try {
			const r = await pingAiFresh(win);
			ping.set({ ok: r.ok, msg: r.msg });
		} finally {
			pinging.set(false);
		}
	};
	return (
		<Row wrap gap={8} style={{ alignItems: "center" }}>
			<Hint
				text={`${TRIGGER_INFO[cfg().mode].label} — next: ${nextRunLabel(cfg())}`}
			/>
			<Hint text={`last: ${lastText()}`} color={C.dim} />
			<View style={{ flex: 1 }} />
			<Btn
				label={pinging() ? "…" : "Ping AI"}
				small
				onPress={() => void doPing()}
			/>
			{ping() ? (
				<Mono size={9} color={ping()?.ok ? C.ok : C.danger}>
					{ping()?.ok ? "●" : "✕"} {ping()?.msg.slice(0, 60)}
				</Mono>
			) : null}
			{cfg().mode !== "manual" ? (
				<Tool
					label={cfg().paused ? "Resume" : "Pause"}
					active={!!cfg().paused}
					onPress={() => patch({ paused: !cfg().paused })}
				/>
			) : null}
			<Btn label="Test" small onPress={() => testFire(w, s, i)} />
			<Btn
				label="Fire now"
				small
				onPress={() => fireJob(win, w, s, i, "manual:test")}
			/>
		</Row>
	);
}
