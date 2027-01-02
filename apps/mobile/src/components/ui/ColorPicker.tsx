import { CheckIcon } from "@/components/ui/icons";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { hexToHsv, type Hsv, hsvToHex, isHex } from "@/lib/color";
import { PALETTE } from "@/lib/design-tokens";

import { Slider } from "./Slider";
import { Icon } from "./styled";
import { TextField } from "./TextField";

interface ColorPickerProps {
	value: string;
	onChange: (hex: string) => void;
}

const degrees = (value: number) => `${Math.round(value)}°`;
const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Palette first, then sliders and a hex field for an exact colour. */
export const ColorPicker = ({ value, onChange }: ColorPickerProps) => {
	// Hue is lost at grey and black, so the sliders keep their own state while dragging.
	const [hsv, setHsv] = useState(() => hexToHsv(value));
	const [hex, setHex] = useState(value);

	const pick = (next: string) => {
		setHsv(hexToHsv(next));
		setHex(next);
		onChange(next);
	};
	const slide = (change: Partial<Hsv>) => {
		const next = { ...hsv, ...change };
		setHsv(next);
		setHex(hsvToHex(next));
		onChange(hsvToHex(next));
	};

	return (
		<View className="py-3">
			<View className="flex-row justify-between px-4 pb-2">
				{PALETTE.map((shades) => (
					<View key={shades[1]} className="gap-1.5">
						{shades.map((shade) => (
							<Pressable
								key={shade}
								accessibilityRole="button"
								accessibilityLabel={`Colour ${shade}`}
								accessibilityState={{ selected: shade === value }}
								onPress={() => pick(shade)}
								style={{ backgroundColor: shade }}
								className="size-9 items-center justify-center rounded-lg border border-muted/30"
							>
								{shade === value && (
									<Icon
										icon={CheckIcon}
										size={18}
										colorClassName={
											hexToHsv(shade).v > 0.75 ? "accent-black" : "accent-white"
										}
									/>
								)}
							</Pressable>
						))}
					</View>
				))}
			</View>
			<Slider
				label="Hue"
				value={hsv.h}
				max={359}
				format={degrees}
				onChange={(h) => slide({ h })}
			/>
			<Slider
				label="Saturation"
				value={hsv.s}
				format={percent}
				onChange={(s) => slide({ s })}
			/>
			<Slider
				label="Brightness"
				value={hsv.v}
				format={percent}
				onChange={(v) => slide({ v })}
			/>
			<View className="flex-row items-center gap-3 px-4 pt-1">
				<View
					className="size-11 rounded-xl border border-muted/50"
					style={{ backgroundColor: value }}
				/>
				<TextField
					className="flex-1"
					accessibilityLabel="Hex colour"
					autoCapitalize="none"
					autoCorrect={false}
					maxLength={7}
					value={hex}
					onChangeText={(text) => {
						setHex(text);
						if (isHex(text)) pick(text.toLowerCase());
					}}
				/>
			</View>
		</View>
	);
};
