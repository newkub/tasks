import { effect, Scroll, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { type FsEntry, fsHome, fsList } from "../../../../../../../packages/app-sdk/src/infra/fs";
import { Modal } from "../../../../../../../packages/app-sdk/src/shared/modal";
import { Btn, C, Col, inputBase, Mono, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { useWin } from "../../../../../../../packages/app-sdk/src/infra/win";

// ---------------------------------------------------------------------------
// Watch-path picker — a small directory browser for the fs.watch trigger's
// `watchPath` field. Browses real dirs via fs.home/fs.list starting at the
// current path (or home); "Watch this folder" hands the path back. Kept
// dependency-free (no CodeDoc) so the agents lane stays self-contained.
// ---------------------------------------------------------------------------

const dirName = (p: string) => p.replace(/[\\/][^\\/]*$/, "");

export function WatchPick(props: {
	winId: string;
	initial: string;
	onPick: (path: string) => void;
	onClose: () => void;
}) {
	const win = useWin();
	const dir = signal(props.initial || "");
	const entries = signal<FsEntry[]>([]);
	const err = signal("");
	const busy = signal(false);

	// Seed: explicit path, else the user's home dir.
	if (!dir()) {
		void fsHome(win)
			.then((h) => dir.set(h.home ?? h.downloads ?? ""))
			.catch(() => {});
	}

	// (Re)list whenever `dir` changes; failures surface inline.
	effect(() => {
		const d = dir().trim();
		entries.set([]);
		if (!d) return;
		void fsList(win, d)
			.then((r) => entries.set((r.entries ?? []).filter((e) => e.dir)))
			.catch((e) => err.set(e instanceof Error ? e.message : String(e)));
	});

	const go = (p: string) => {
		dir.set(p);
		err.set("");
	};
	const up = () => {
		const p = dirName(dir());
		if (p && p !== dir()) go(p);
	};
	const pick = async () => {
		const d = dir().trim();
		if (!d) return;
		busy.set(true);
		try {
			// Confirm the dir is listable before handing it to fs.watch.
			await fsList(win, d);
			props.onPick(d);
		} catch (e) {
			err.set(e instanceof Error ? e.message : String(e));
		} finally {
			busy.set(false);
		}
	};

	return (
		<Modal onClose={props.onClose}>
			<Col
				style={{
					width: 460,
					maxHeight: 420,
					backgroundColor: C.panel,
					borderRadius: 12,
					borderWidth: 1,
					borderColor: C.border,
					padding: 12,
					gap: 8,
				}}
			>
				<Text style={{ fontSize: 12, fontWeight: "700", color: C.fg }}>
					Watch folder
				</Text>
				<Row gap={6}>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Input
							style={[inputBase, { height: 24, fontSize: 10 }]}
							value={dir()}
							onChange={({ value }) => dir.set(value)}
							onSubmit={() => go(dir())}
							placeholder="Folder path…"
						/>
					</View>
					<Tool label="Go" onPress={() => go(dir())} />
					<Tool label="↑" onPress={up} />
				</Row>
				<Mono size={10} color={C.dim}>
					{dir() || "…"}
				</Mono>
				{err() ? (
					<Text style={{ fontSize: 10, color: C.danger }}>{err()}</Text>
				) : null}
				<Scroll style={{ flex: 1, minHeight: 0, maxHeight: 220 }}>
					{entries().map((e) => (
						<View
							onPress={() => go(e.path)}
							hoverStyle={{ backgroundColor: C.elevated }}
							style={{
								flexDirection: "row",
								alignItems: "center",
								paddingVertical: 4,
								paddingHorizontal: 6,
								borderRadius: 6,
								gap: 6,
							}}
						>
							<Text style={{ fontSize: 11, color: C.primary }}>▸</Text>
							<Mono size={10} color={C.muted}>
								{e.name}/
							</Mono>
						</View>
					))}
					{dir() && entries().length === 0 && !err() ? (
						<Text style={{ fontSize: 10, color: C.dim, padding: 8 }}>
							No subfolders — this folder can still be watched.
						</Text>
					) : null}
				</Scroll>
				<Row style={{ justifyContent: "flex-end", gap: 8 }}>
					<Btn label="Cancel" small onPress={props.onClose} />
					<Btn
						label={busy() ? "Checking…" : "Watch this folder"}
						primary
						small
						disabled={busy() || !dir().trim()}
						onPress={() => void pick()}
					/>
				</Row>
			</Col>
		</Modal>
	);
}
