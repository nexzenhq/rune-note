import { type ComponentType, type ReactNode, useState } from "react";

import { IconButton, type IconButtonProps } from "./IconButton";
import { type Anchor, Popover, useMeasure } from "./Popover";

interface PopoverButtonProps extends Pick<
	IconButtonProps,
	"icon" | "label" | "selected"
> {
	/** The button itself, for places with a button style of their own. */
	as?: ComponentType<Pick<IconButtonProps, "icon" | "label" | "selected" | "onPress">>;
	width?: number;
	/** Gets `close`, for items that finish the job. */
	children: (close: () => void) => ReactNode;
}

/** Icon button that opens a popover. */
export const PopoverButton = ({
	as: Button = IconButton,
	width,
	children,
	...button
}: PopoverButtonProps) => {
	const [anchor, setAnchor] = useState<Anchor | null>(null);
	const close = () => setAnchor(null);
	const measure = useMeasure();
	return (
		<>
			<Button {...button} onPress={(event) => measure(event, setAnchor, 20)} />
			<Popover anchor={anchor} onClose={close} width={width}>
				{children(close)}
			</Popover>
		</>
	);
};
