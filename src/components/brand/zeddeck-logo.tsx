import zeddeckLogoUrl from "@/assets/zeddeck-logo.webp";
import { cn } from "@/lib/utils";

const LOGO_SIZE_CLASSES = {
	sm: "size-8",
	md: "size-10",
	lg: "size-12",
} as const;

const LOGO_PIXEL_SIZES = {
	sm: 32,
	md: 40,
	lg: 48,
} as const;

export type ZedDeckLogoSize = keyof typeof LOGO_SIZE_CLASSES;

export interface ZedDeckLogoProps {
	size?: ZedDeckLogoSize;
	alt?: string;
	className?: string;
}

export function ZedDeckLogo({ size = "sm", alt = "", className }: ZedDeckLogoProps) {
	const px = LOGO_PIXEL_SIZES[size];
	const isDecorative = alt.length === 0;

	return (
		<img
			src={zeddeckLogoUrl}
			alt={alt}
			aria-hidden={isDecorative || undefined}
			width={px}
			height={px}
			draggable={false}
			decoding="async"
			className={cn("shrink-0 object-contain select-none", LOGO_SIZE_CLASSES[size], className)}
		/>
	);
}
