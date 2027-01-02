import { CopyIcon, FilePlusIcon, FileTextIcon, GalleryIcon } from "@/components/ui/icons";
import { useState } from "react";
import { View } from "react-native";

import { PaperPicker } from "@/components/library/PaperPicker";
import { MenuDivider, MenuHeading, MenuItem } from "@/components/ui/MenuItem";
import { Segmented } from "@/components/ui/Segmented";
import { nextPage } from "@/lib/next-page";
import { pageFromPaper } from "@/lib/papers";
import { pdfPages, pickPdfs, pickPictures, picturePage } from "@/services/files";
import { insertPages, type NewPage } from "@/stores/library-store";
import { attempt } from "@/stores/notice-store";
import { updateSettings, useSettingsStore } from "@/stores/settings-store";
import type { NoteDocument } from "@/types/library";

import { BarMenu } from "./Bar";

interface AddPageMenuProps {
	document: NoteDocument;
	current: number;
	/** Called with the index of the first new page. */
	onAdded: (index: number) => void;
}

const POSITIONS = [
	{ value: "before", label: "Before" },
	{ value: "after", label: "After" },
	{ value: "end", label: "At the end" },
] as const;

export const AddPageMenu = ({ document, current, onAdded }: AddPageMenuProps) => {
	const [position, setPosition] = useState<(typeof POSITIONS)[number]["value"]>("after");
	const paper = useSettingsStore((state) => state.lastPaper);
	const at = { before: current, after: current + 1, end: document.pages.length }[
		position
	];
	const add = (pages: NewPage[]) => {
		if (pages.length === 0) return;
		insertPages(document.id, at, pages);
		onAdded(at);
	};
	return (
		<BarMenu icon={FilePlusIcon} label="Add page">
			{(close) => {
				const run = (task: () => Promise<NewPage[]>) => () => {
					close();
					void attempt(task).then((pages) => pages && add(pages));
				};
				return (
					<View className="py-2">
						<Segmented
							className="mx-4 my-2"
							options={POSITIONS}
							value={position}
							onChange={setPosition}
						/>
						<MenuItem
							icon={CopyIcon}
							label="Same paper as this page"
							onPress={() => {
								close();
								add([nextPage(document, current)]);
							}}
						/>
						<MenuItem
							icon={GalleryIcon}
							label="Pictures"
							onPress={run(async () => (await pickPictures(true)).map(picturePage))}
						/>
						<MenuItem
							icon={FileTextIcon}
							label="PDF pages"
							onPress={run(async () => {
								const files = await Promise.all(((await pickPdfs()) ?? []).map(pdfPages));
								return files.flatMap((file) => file.pages);
							})}
						/>
						<MenuDivider />
						<MenuHeading>Paper</MenuHeading>
						<View className="px-4 pt-1 pb-3">
							<PaperPicker
								thumb={62}
								value={paper}
								onChange={(choice) => {
									close();
									updateSettings({ lastPaper: choice });
									add([pageFromPaper(choice)]);
								}}
							/>
						</View>
					</View>
				);
			}}
		</BarMenu>
	);
};
