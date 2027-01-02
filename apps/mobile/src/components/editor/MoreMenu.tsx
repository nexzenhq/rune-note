import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { PaperPicker } from "@/components/library/PaperPicker";
import { PageThumb } from "@/components/PageThumb";
import { AppText } from "@/components/ui/AppText";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import {
	ClipboardCopyIcon,
	FileTextIcon,
	FlatBrushIcon,
	GoToIcon,
	HandIcon,
	PenIcon,
	RulerAngularIcon,
	SliderVerticalIcon,
	TrashIcon,
	TuningIcon,
} from "@/components/ui/icons";
import { MenuDivider, MenuHeading, MenuItem, MenuList } from "@/components/ui/MenuItem";
import { PromptDialog } from "@/components/ui/PromptDialog";
import { PAPER_COLORS } from "@/lib/design-tokens";
import { DEFAULT_PAPER } from "@/lib/papers";
import { deletePages, duplicatePages, updatePages } from "@/stores/library-store";
import { attempt, notify } from "@/stores/notice-store";
import { updateSettings, useSettingsStore } from "@/stores/settings-store";
import type { NoteDocument } from "@/types/library";

import { BarMenu } from "./Bar";
import { NoteDetails } from "./NoteDetails";

interface MoreMenuProps {
	document: NoteDocument;
	current: number;
	fingerDraws: boolean;
	/** Adds the note's name and details, for layouts that do not show the title. */
	withDetails: boolean;
	onGoTo: (index: number) => void;
	onClearPage: () => void;
}

type DialogName = "goto" | "paper" | "delete";

const MoreItems = ({
	document,
	current,
	fingerDraws,
	withDetails,
	onClearPage,
	close,
	onDialog,
}: Omit<MoreMenuProps, "onGoTo"> & {
	close: () => void;
	onDialog: (name: DialogName) => void;
}) => {
	const router = useRouter();
	const vertical = useSettingsStore((state) => state.vertical);
	const [details, setDetails] = useState(false);
	const page = document.pages[current];
	const count = document.pages.length;
	const run = (action: () => void) => () => {
		close();
		action();
	};
	if (details)
		return <NoteDetails document={document} current={current} onClose={close} />;
	return (
		<View className="pb-1">
			<MenuHeading>Page settings</MenuHeading>
			<View className="flex-row items-center justify-between px-4 pb-2">
				<AppText variant="headline" tone="muted" className="text-xl">
					Page <AppText className="font-sans-semibold text-xl">{current + 1}</AppText>/
					{count}
				</AppText>
				{page && <PageThumb page={page} width={44} className="rounded-lg" />}
			</View>
			<MenuDivider />
			<MenuList>
				{page && (
					<MenuItem
						icon={ClipboardCopyIcon}
						label="Duplicate page"
						onPress={run(
							() =>
								void attempt(async () => {
									await duplicatePages(document.id, [page.id]);
									notify("The copy is on the next page");
								}),
						)}
					/>
				)}
				{!page?.file && (
					<MenuItem
						icon={RulerAngularIcon}
						label="Change paper"
						onPress={run(() => onDialog("paper"))}
					/>
				)}
				<MenuItem
					icon={GoToIcon}
					label="Go to page"
					value={`1 to ${count}`}
					onPress={run(() => onDialog("goto"))}
				/>
				{/* Does not ask first, as undo brings everything back. */}
				<MenuItem
					icon={FlatBrushIcon}
					danger
					label="Clear page"
					onPress={run(onClearPage)}
				/>
				<MenuItem
					icon={TrashIcon}
					danger
					label="Move page to trash"
					onPress={run(() => onDialog("delete"))}
				/>
			</MenuList>
			<MenuHeading>Other settings</MenuHeading>
			<MenuList>
				{withDetails && (
					<MenuItem
						icon={FileTextIcon}
						label="Note"
						value={document.title}
						onPress={() => setDetails(true)}
					/>
				)}
				<MenuItem
					icon={SliderVerticalIcon}
					label="Scroll direction"
					value={vertical ? "Vertical" : "Horizontal"}
					onPress={() => updateSettings({ vertical: !vertical })}
				/>
				<MenuItem
					icon={HandIcon}
					label="One finger"
					value={fingerDraws ? "Draws" : "Scrolls"}
					onPress={() => updateSettings({ fingerMode: fingerDraws ? "scroll" : "draw" })}
				/>
				<MenuItem
					icon={PenIcon}
					label="Stylus and palm rejection"
					onPress={run(() => router.push("/settings"))}
				/>
			</MenuList>
		</View>
	);
};

/** Everything about the current page and note that does not need its own button. */
export const MoreMenu = ({ onGoTo, ...props }: MoreMenuProps) => {
	const { document, current } = props;
	const [dialog, setDialog] = useState<DialogName | null>(null);
	const page = document.pages[current];
	const closeDialog = () => setDialog(null);
	return (
		<>
			<BarMenu icon={TuningIcon} label="Page and note settings">
				{(close) => <MoreItems {...props} close={close} onDialog={setDialog} />}
			</BarMenu>
			{dialog === "goto" && (
				<PromptDialog
					title={`Go to page (1 to ${document.pages.length})`}
					action="Go"
					keyboard="number-pad"
					onSubmit={(text) => {
						const index = Number.parseInt(text, 10) - 1;
						if (index >= 0) onGoTo(Math.min(index, document.pages.length - 1));
					}}
					onClose={closeDialog}
				/>
			)}
			{dialog === "paper" && page && (
				<Dialog title="Change paper" onClose={closeDialog}>
					<ScrollView className="max-h-96">
						<PaperPicker
							thumb={72}
							value={DEFAULT_PAPER}
							onChange={({ paper }) => {
								// Covers carry a cover colour, which would make odd writing paper.
								const color = page.paper.startsWith("cover-")
									? PAPER_COLORS.white
									: page.color;
								updatePages(document.id, [page.id], { paper, color });
								closeDialog();
							}}
						/>
					</ScrollView>
				</Dialog>
			)}
			{dialog === "delete" && page && (
				<ConfirmDialog
					title="Move this page to the trash?"
					message="You can bring it back from there."
					action="Move to trash"
					onConfirm={() => deletePages(document.id, [page.id])}
					onClose={closeDialog}
				/>
			)}
		</>
	);
};
