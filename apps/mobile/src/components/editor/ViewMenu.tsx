import { DockedIcon, EyeScanIcon, FloatingIcon, FocusIcon } from "@/components/ui/icons";
import { MenuDivider, MenuHeading, MenuItem, MenuList } from "@/components/ui/MenuItem";
import { SwitchRow } from "@/components/ui/SwitchRow";
import type { SolarIcon } from "@/components/ui/styled";
import type { EditorLayout } from "@/lib/editor-layout";

import { BarMenu } from "./Bar";

interface ViewMenuProps {
	layout: EditorLayout;
	/** Phones have no docked layout. */
	phone: boolean;
	reading: boolean;
	onLayout: (layout: EditorLayout) => void;
	onReading: (reading: boolean) => void;
}

const LAYOUTS: { value: EditorLayout; label: string; detail: string; icon: SolarIcon }[] =
	[
		{
			value: "docked",
			label: "Docked",
			detail: "Toolbars above the page",
			icon: DockedIcon,
		},
		{
			value: "floating",
			label: "Floating",
			detail: "Toolbars over a full-screen page",
			icon: FloatingIcon,
		},
		{
			value: "focus",
			label: "Focus",
			detail: "Only the page and this button",
			icon: FocusIcon,
		},
	];

/** The eye: which layout the editor shows, and whether the page can be written on. */
export const ViewMenu = ({
	layout,
	phone,
	reading,
	onLayout,
	onReading,
}: ViewMenuProps) => (
	<BarMenu icon={EyeScanIcon} label="Layout" selected={reading} width={320}>
		{(close) => (
			<>
				<MenuHeading>Layout</MenuHeading>
				<MenuList>
					{LAYOUTS.filter(({ value }) => !phone || value !== "docked").map(
						({ value, ...item }) => (
							<MenuItem
								key={value}
								{...item}
								checked={value === layout}
								onPress={() => {
									close();
									onLayout(value);
								}}
							/>
						),
					)}
				</MenuList>
				<MenuDivider />
				<SwitchRow
					label="Read only"
					detail="Hides tools, ignores the pen"
					value={reading}
					onChange={(next) => {
						close();
						onReading(next);
					}}
				/>
			</>
		)}
	</BarMenu>
);
