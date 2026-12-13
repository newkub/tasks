import { View } from "nsh";
import { C } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { DAY_W, type GanttPlan, LABEL_W, ROW_H } from "../../../domain/tasks-gantt-core";

// ---------------------------------------------------------------------------
// Gantt dependency arrows — one elbow per `blockedBy` edge: horizontal run
// at the blocker's row mid, a vertical drop/rise to the blocked row, and a
// small arrow tick at the end. Extracted from tasks-gantt.tsx for the
// 250-line cap.
// ---------------------------------------------------------------------------

export function DepArrow(props: { plan: GanttPlan; x: (n: number) => number }) {
	const { plan, x } = props;
	const out: { key: string; style: Record<string, unknown> }[] = [];
	for (const r of plan.rows) {
		const i = plan.rowOf.get(r.t.id);
		if (i === undefined) continue;
		const yB = i * ROW_H + ROW_H / 2;
		for (const bid of r.t.blockedBy ?? []) {
			const j = plan.rowOf.get(bid);
			if (j === undefined) continue;
			const bp = plan.rows[j]!;
			const yA = j * ROW_H + ROW_H / 2;
			const xa = LABEL_W + x(bp.end) + DAY_W - 2;
			const xb = LABEL_W + x(r.start);
			const key = `${bid}->${r.t.id}`;
			if (xb > xa + 4) {
				out.push({
					key: `${key}-h`,
					style: {
						position: "absolute",
						left: xa,
						top: yA - 0.5,
						width: xb - xa - 3,
						height: 1,
						backgroundColor: C.warning,
					},
				});
				out.push({
					key: `${key}-v`,
					style: {
						position: "absolute",
						left: xb - 3,
						top: Math.min(yA, yB),
						width: 1,
						height: Math.abs(yB - yA) || 1,
						backgroundColor: C.warning,
					},
				});
				out.push({
					key: `${key}-a`,
					style: {
						position: "absolute",
						left: xb - 3,
						top: yB - 3,
						width: 4,
						height: 1,
						backgroundColor: C.warning,
					},
				});
			} else if (yA !== yB) {
				// Overlapping/backward bars — just connect the rows.
				out.push({
					key: `${key}-v`,
					style: {
						position: "absolute",
						left: xa + 2,
						top: Math.min(yA, yB),
						width: 1,
						height: Math.abs(yB - yA),
						backgroundColor: C.warning,
					},
				});
			}
		}
	}
	return (
		<View
			style={{
				position: "absolute",
				left: 0,
				top: 0,
				width: LABEL_W + (plan.hi - plan.lo + 1) * DAY_W,
				height: plan.rows.length * ROW_H,
			}}
		>
			{out.map((s) => (
				<View style={s.style} />
			))}
		</View>
	);
}
