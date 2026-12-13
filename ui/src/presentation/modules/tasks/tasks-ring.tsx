import { Canvas } from "nsh";
import { C } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Progress ring — overall done % as a Canvas arc (track + progress + the
// percent label), replacing a bare bar where a compact "completion" glyph
// reads better. The draw pass re-runs when `pct` changes (signals read
// inside `draw` are tracked).
// ---------------------------------------------------------------------------

export function ProgressRing(props: {
	pct: () => number;
	size?: number;
	color?: string;
}) {
	const size = () => props.size ?? 30;
	return (
		<Canvas
			style={{ width: size(), height: size() }}
			draw={(cx, s) => {
				const w = s.width;
				const h = s.height;
				const c = { x: w / 2, y: h / 2 };
				const r = Math.min(w, h) / 2 - 3;
				const p = Math.max(0, Math.min(100, props.pct())) / 100;
				const start = -Math.PI / 2;
				const end = start + Math.PI * 2 * p;
				cx.lineCap = "round";
				cx.lineWidth = Math.max(2, r * 0.28);
				cx.strokeStyle = C.elevated;
				cx.beginPath();
				cx.arc(c.x, c.y, r, start, start + Math.PI * 2);
				cx.stroke();
				if (p > 0) {
					cx.strokeStyle = props.color ?? C.ok;
					cx.beginPath();
					cx.arc(c.x, c.y, r, start, end);
					cx.stroke();
				}
				cx.fillStyle = C.dim;
				cx.font = `700 ${Math.max(7, r * 0.62)}px sans-serif`;
				cx.textAlign = "center";
				cx.textBaseline = "middle";
				cx.fillText(`${Math.round(p * 100)}`, c.x, c.y + 0.5);
			}}
		/>
	);
}
