import { effect, Storage, signal, Text, View } from "nsh";
import { appData, setAppData } from "../../../../../../../packages/app-sdk/src/infra/app-data";
import { Plain } from "../../../../../../../packages/app-sdk/src/shared/fields";
import { fsList } from "../../../../../../../packages/app-sdk/src/infra/fs";
import { PREFS_KEY, setPref } from "../../../../../../../packages/app-sdk/src/infra/prefs";
import { setSpace } from "../../../../../../../packages/app-sdk/src/infra/space";
import {
	addSpaceItem,
	selectSpaceItem,
	spaceItems,
} from "../../../../../../../packages/app-sdk/src/infra/space-items";
import { Btn, C, Col, Hint, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { useWin } from "../../../../../../../packages/app-sdk/src/infra/win";

// ---------------------------------------------------------------------------
// Tasks → Code repo link — each project item can pin a repository folder.
// Setting the path lists it once: a `.git` entry flips the ⎇ badge. "Open in
// Code" reuses the code-space item already bound to that root (tracked in a
// `coderepos:<win>` pref index) or mints one and seeds its `root`.
// ---------------------------------------------------------------------------

const indexKey = (w: string) => `coderepos:${w}`;

async function repoIndex(w: string): Promise<Record<string, string>> {
	try {
		const raw = await Storage.getItem(PREFS_KEY);
		const p = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
		const v = p[indexKey(w)];
		return v && typeof v === "object" ? (v as Record<string, string>) : {};
	} catch {
		return {};
	}
}

export function RepoBar(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const win = useWin();
	const repo = appData<string>(w, s, i, "repopath", "");
	const draft = signal("");
	const isGit = signal(false);
	const checking = signal(false);
	const note = signal("");

	const probe = async (path: string) => {
		const p = path.trim();
		if (!p) {
			isGit.set(false);
			return;
		}
		checking.set(true);
		try {
			const r = await fsList(win, p);
			if (r?.error) {
				isGit.set(false);
				note.set(r.error);
			} else {
				isGit.set((r?.entries ?? []).some((e) => e.name === ".git"));
				note.set("");
			}
		} catch {
			isGit.set(false);
			note.set("folder not readable");
		} finally {
			checking.set(false);
		}
	};

	// Re-probe whenever the stored path changes (mount + external edits).
	effect(() => {
		const p = repo();
		draft.set(p);
		void probe(p);
	});

	const apply = () => {
		setAppData(w, s, i, "repopath", draft().trim());
	};

	const openInCode = async () => {
		const path = repo().trim();
		if (!path) return;
		const idx = await repoIndex(w);
		let itemId: string | undefined = idx[path];
		if (
			itemId &&
			!spaceItems(w, "code")().items.some((it) => it.id === itemId)
		) {
			itemId = undefined;
		}
		if (!itemId) {
			addSpaceItem(w, "code", () => path.split(/[\\/]/).pop() || "repo");
			const items = spaceItems(w, "code")().items;
			itemId = items[items.length - 1]?.id;
			if (!itemId) return;
			setAppData(w, "code", itemId, "root", path);
			idx[path] = itemId;
			setPref(indexKey(w), idx);
		}
		selectSpaceItem(w, "code", itemId);
		setSpace(w, "code");
	};

	return (
		<Col
			style={{
				paddingHorizontal: 10,
				paddingVertical: 6,
				gap: 4,
				borderBottomWidth: 1,
				borderBottomColor: C.border,
			}}
		>
			<Row style={{ gap: 6, alignItems: "center" }}>
				<Text style={{ fontSize: 11, color: C.dim, width: 42 }}>Repo</Text>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Plain
						value={() => draft()}
						onChange={(v) => draft.set(v)}
						onSubmit={apply}
						placeholder="path/to/repo — detects .git"
						accessibilityLabel="Repository folder path"
					/>
				</View>
				{checking() ? (
					<Text style={{ fontSize: 10, color: C.dim }}>…</Text>
				) : null}
				{repo() && isGit() ? (
					<Text style={{ fontSize: 11, color: C.ok }}>⎇ git</Text>
				) : null}
				{repo() ? (
					<Btn label="Open in Code" small onPress={() => void openInCode()} />
				) : null}
			</Row>
			{note() ? <Hint text={note()} color={C.danger} /> : null}
		</Col>
	);
}
