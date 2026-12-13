import { signal, Text, View } from "nsh";
import { C, Mono, Plain } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Editable table cell — click to swap the read-only Mono for a Plain input;
// commits on every change (validated by `accept`). Used by the table view
// for due/assignee/folder/points inline editing.
// ---------------------------------------------------------------------------

export function EditableCell(props: {
	text: () => string;
	onSet: (v: string) => void;
	/// Return true to accept the value; rejected keystrokes are ignored.
	accept?: (v: string) => boolean;
	width?: number;
	placeholder?: string;
}) {
	const editing = signal(false);
	return (
		<View style={{ width: props.width }}>
			{editing() ? (
				<Plain
					flex={1}
					value={props.text}
					onChange={(v) => {
						if (props.accept && !props.accept(v)) return;
						props.onSet(v);
					}}
					onSubmit={() => editing.set(false)}
					placeholder={props.placeholder ?? "…"}
				/>
			) : (
				<View
					onPress={() => editing.set(true)}
					hoverStyle={{ backgroundColor: C.hover }}
					style={{ paddingHorizontal: 4, paddingVertical: 2 }}
				>
					<Mono size={9} color={C.muted}>
						{props.text() || "—"}
					</Mono>
				</View>
			)}
		</View>
	);
}

/// Small read-only chip for cells that shouldn't edit inline (status,
/// priority dots stay visual; the text next to them can still edit).
export function CellText(props: { text: string; color?: string }) {
	return (
		<Text style={{ fontSize: 9, color: props.color ?? C.muted }}>
			{props.text}
		</Text>
	);
}
