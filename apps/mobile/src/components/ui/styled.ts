import { Image as ExpoImage } from "expo-image";
import { createElement } from "react";
import { processColor } from "react-native";
import { withUniwind } from "uniwind";

import { IconView } from "@/modules/riha-ink";

/**
 * Third-party components wrapped once so they accept `className`.
 * Never wrap react-native components; they support `className` already.
 */
export const Image = withUniwind(ExpoImage);

/** Anything from `icons.ts`, which has the shapes as text. */
export type SolarIcon = `${"f" | "e" | "s"}${string}`;

interface GlyphProps {
	icon: SolarIcon;
	size?: number;
	color?: string;
}

const Glyph = ({ icon, size = 20, color }: GlyphProps) =>
	createElement(IconView, {
		shapes: icon,
		color: processColor(color) as number,
		style: { width: size, height: size },
	});

/** Any icon from `icons.ts`, coloured with `colorClassName="accent-*"`. */
export const Icon = withUniwind(Glyph);
