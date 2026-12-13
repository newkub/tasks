import { Text, View } from "nsh";
import { C } from "../../../../../../../packages/app-sdk/src/shared/ui";
import type { JobState } from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Job status chip — uppercase status label in a bordered box; the border
// flashes while a fresh "done" is on screen.
// ---------------------------------------------------------------------------

export function StatusChip(props: {
	job: () => JobState;
	color: () => string;
	flash: () => boolean;
}) {
	return (
		<View
			style={{
				paddingHorizontal: 8,
				paddingVertical: 3,
				borderRadius: 6,
				borderWidth: 1,
				borderColor: props.flash() ? C.warning : C.border,
			}}
		>
			<Text
				style={{
					fontSize: 10,
					fontWeight: "700",
					color: props.color(),
					textTransform: "uppercase",
				}}
			>
				{props.job().status}
			</Text>
		</View>
	);
}
