/** Android colour int (signed ARGB) from `#rrggbb`. The native side takes these. */
export const toArgb = (hex: string, alpha = 1): number =>
	(Math.round(alpha * 255) << 24) | Number.parseInt(hex.slice(1, 7), 16);

/** `#rrggbb` from a colour int of the native side. */
export const fromArgb = (argb: number): string =>
	`#${(argb & 0xffffff).toString(16).padStart(6, "0")}`;

export interface Hsv {
	/** 0 to 360. */
	h: number;
	/** 0 to 1. */
	s: number;
	/** 0 to 1. */
	v: number;
}

export const hsvToHex = ({ h, s, v }: Hsv): string => {
	const channel = (n: number) => {
		const k = (n + h / 60) % 6;
		const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
		return Math.round(value * 255)
			.toString(16)
			.padStart(2, "0");
	};
	return `#${channel(5)}${channel(3)}${channel(1)}`;
};

export const hexToHsv = (hex: string): Hsv => {
	const n = Number.parseInt(hex.slice(1, 7), 16);
	const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255) as [
		number,
		number,
		number,
	];
	const v = Math.max(r, g, b);
	const d = v - Math.min(r, g, b);
	const sector =
		d === 0
			? 0
			: v === r
				? ((g - b) / d + 6) % 6
				: v === g
					? (b - r) / d + 2
					: (r - g) / d + 4;
	return { h: sector * 60, s: v === 0 ? 0 : d / v, v };
};

export const isHex = (text: string) => /^#[\da-f]{6}$/iu.test(text);
