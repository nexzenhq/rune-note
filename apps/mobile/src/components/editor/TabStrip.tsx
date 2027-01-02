import { CloseIcon } from "@/components/ui/icons";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";

import { AppText } from "@/components/ui/AppText";
import { Icon } from "@/components/ui/styled";
import {
	useWindowControls,
	WindowControlsSpace,
} from "@/components/ui/WindowControlsSpace";
import { cn } from "@/lib/cn";
import type { NoteDocument } from "@/types/library";

interface TabStripProps {
	documents: NoteDocument[];
	activeId: string;
	/** At the top of the screen, where an iPad may have its window buttons. */
	first: boolean;
	onSelect: (id: string) => void;
	onClose: (id: string) => void;
}

/** Open notes, one tap apart. */
export const TabStrip = ({
	documents,
	activeId,
	first,
	onSelect,
	onClose,
}: TabStripProps) => {
	// A percentage width here goes stale when the tablet is turned.
	const { width } = useWindowDimensions();
	const controls = useWindowControls();
	return (
		<View className="flex-row border-t border-border">
			{first && <WindowControlsSpace />}
			<ScrollView
				horizontal
				showsHorizontalScrollIndicator={false}
				className="shrink bg-screen"
				contentContainerStyle={{ minWidth: first ? width - controls.width : width }}
			>
				{documents.map(({ id, title }) => {
					const active = id === activeId;
					return (
						<Pressable
							key={id}
							accessibilityRole="tab"
							accessibilityLabel={title}
							accessibilityState={{ selected: active }}
							onPress={() => onSelect(id)}
							className={cn(
								"h-10 min-w-40 flex-1 flex-row items-center border-r border-border pr-3",
								active && "bg-bar",
							)}
						>
							<Pressable
								accessibilityRole="button"
								accessibilityLabel={`Close ${title}`}
								hitSlop={4}
								onPress={() => onClose(id)}
								className="size-10 items-center justify-center"
							>
								<Icon icon={CloseIcon} size={14} colorClassName="accent-muted" />
							</Pressable>
							<AppText
								variant="caption"
								tone={active ? "default" : "muted"}
								numberOfLines={1}
								className="flex-1 text-center font-sans-medium"
							>
								{title}
							</AppText>
						</Pressable>
					);
				})}
			</ScrollView>
		</View>
	);
};
