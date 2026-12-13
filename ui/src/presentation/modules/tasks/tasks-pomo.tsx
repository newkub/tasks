import { signal, Text, View } from "nsh";
import { notifyInfo } from "../../../../../../../packages/app-sdk/src/infra/notify";
import { Btn, C, Col, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Pomodoro focus timer — 25/5 work/break cycles with a session counter.
// State lives in module signals so the panel can unmount/remount (view
// switches, panel toggles) without losing the running clock; the 1s ticker
// self-clears when the module unloads.
// ---------------------------------------------------------------------------

const WORK_S = 25 * 60;
const BREAK_S = 5 * 60;

const phase = signal<"work" | "break">("work");
const left = signal(WORK_S);
const running = signal(false);
const cycles = signal(0);
/// Optional label of the task being focused (set by the focus view).
const focusLabel = signal("");

let timer: ReturnType<typeof setInterval> | undefined;
if (!timer) {
	timer = setInterval(() => {
		if (!running() || left() > 0) {
			if (running()) left.set(left() - 1);
			return;
		}
		// Phase complete — notify and flip.
		if (phase() === "work") {
			notifyInfo("Pomodoro done", focusLabel() || "Focus session complete");
			phase.set("break");
			left.set(BREAK_S);
		} else {
			cycles.set(cycles() + 1);
			notifyInfo("Break over", "Back to focus");
			phase.set("work");
			left.set(WORK_S);
		}
	}, 1000);
}

const fmt = (s: number) =>
	`${Math.floor(s / 60)}:${`${s % 60}`.padStart(2, "0")}`;

/// Set the label shown in completion notifications (focus view hooks this).
export function setPomoFocus(label: string) {
	focusLabel.set(label);
}

export function Pomodoro(props: { compact?: boolean }) {
	const toggle = () => running.set(!running());
	const reset = () => {
		running.set(false);
		phase.set("work");
		left.set(WORK_S);
	};
	const skip = () => {
		if (phase() === "work") {
			phase.set("break");
			left.set(BREAK_S);
		} else {
			cycles.set(cycles() + 1);
			phase.set("work");
			left.set(WORK_S);
		}
	};
	return (
		<Col
			gap={4}
			style={{
				padding: 10,
				backgroundColor: C.panel,
				borderRadius: 8,
			}}
		>
			<Row gap={8} style={{ alignItems: "center" }}>
				<Text
					style={{
						fontSize: 20,
						fontWeight: "700",
						fontVariant: ["tabular-nums"],
						color: phase() === "work" ? C.primary : C.ok,
					}}
				>
					{fmt(left())}
				</Text>
				<Text style={{ fontSize: 10, color: C.dim }}>
					{phase() === "work" ? "focus" : "break"} · {cycles()} cycles
					{focusLabel() ? ` · ${focusLabel()}` : ""}
				</Text>
				<View style={{ flex: 1 }} />
				<Btn label={running() ? "pause" : "start"} small onPress={toggle} />
				<Btn label="skip" small onPress={skip} />
				<Btn label="reset" small onPress={reset} />
			</Row>
			{props.compact ? null : (
				<Text style={{ fontSize: 9, color: C.dim }}>
					25 min focus → 5 min break. Notifications fire on each switch.
				</Text>
			)}
		</Col>
	);
}
