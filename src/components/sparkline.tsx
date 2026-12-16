import { memo, useMemo } from "react";

import { cn } from "@/lib/utils";

export type SparklineTone = "neutral" | "online" | "warning" | "destructive";

export interface SparklineProps {
	readonly data: readonly number[];
	readonly label: string;
	readonly min?: number;
	readonly max?: number;
	readonly tone?: SparklineTone;
	readonly showArea?: boolean;
	readonly showEndDot?: boolean;
	readonly height?: number;
	readonly className?: string;
}

const VIEWBOX_WIDTH = 120;
const VIEWBOX_HEIGHT = 32;
const PADDING_X = 2;
const PADDING_Y = 3;

const TONE_CLASSES: Readonly<Record<SparklineTone, { stroke: string; fill: string; dot: string }>> =
	{
		neutral: {
			stroke: "stroke-foreground/75",
			fill: "fill-foreground/8",
			dot: "fill-foreground",
		},
		online: {
			stroke: "stroke-status-online",
			fill: "fill-status-online/12",
			dot: "fill-status-online",
		},
		warning: {
			stroke: "stroke-status-warning",
			fill: "fill-status-warning/12",
			dot: "fill-status-warning",
		},
		destructive: {
			stroke: "stroke-destructive",
			fill: "fill-destructive/12",
			dot: "fill-destructive",
		},
	};

interface SparklineGeometry {
	readonly linePath: string;
	readonly areaPath: string;
	readonly lastPoint: { readonly x: number; readonly y: number } | null;
}

function formatCoord(value: number): string {
	return value.toFixed(2);
}

function buildSparklineGeometry(
	data: readonly number[],
	explicitMin?: number,
	explicitMax?: number,
): SparklineGeometry {
	const finitePoints = data.filter((value) => Number.isFinite(value));
	if (finitePoints.length === 0) {
		return { linePath: "", areaPath: "", lastPoint: null };
	}

	const usableWidth = VIEWBOX_WIDTH - PADDING_X * 2;
	const usableHeight = VIEWBOX_HEIGHT - PADDING_Y * 2;
	const bottomY = VIEWBOX_HEIGHT - PADDING_Y;

	let minVal = explicitMin !== undefined && Number.isFinite(explicitMin) ? explicitMin : Infinity;
	let maxVal = explicitMax !== undefined && Number.isFinite(explicitMax) ? explicitMax : -Infinity;

	if (minVal === Infinity || maxVal === -Infinity) {
		let observedMin = Infinity;
		let observedMax = -Infinity;
		for (const value of finitePoints) {
			if (value < observedMin) observedMin = value;
			if (value > observedMax) observedMax = value;
		}
		if (minVal === Infinity) {
			minVal = observedMin >= 0 ? 0 : observedMin;
		}
		if (maxVal === -Infinity) {
			maxVal = observedMax;
		}
	}

	const range = maxVal - minVal;

	const toY = (value: number): number => {
		if (range <= 0) {
			// Flat series: render calmly near the middle when non-zero, or along the baseline when 0.
			return value === 0 ? bottomY : PADDING_Y + usableHeight * 0.5;
		}
		const normalized = Math.min(1, Math.max(0, (value - minVal) / range));
		return PADDING_Y + (1 - normalized) * usableHeight;
	};

	if (finitePoints.length === 1) {
		const y = toY(finitePoints[0]);
		const startX = PADDING_X;
		const endX = VIEWBOX_WIDTH - PADDING_X;
		const linePath = `M ${formatCoord(startX)} ${formatCoord(y)} L ${formatCoord(endX)} ${formatCoord(y)}`;
		const areaPath = `${linePath} L ${formatCoord(endX)} ${formatCoord(bottomY)} L ${formatCoord(startX)} ${formatCoord(bottomY)} Z`;
		return {
			linePath,
			areaPath,
			lastPoint: { x: endX, y },
		};
	}

	const stepX = usableWidth / (finitePoints.length - 1);
	const coords = finitePoints.map((value, index) => ({
		x: PADDING_X + index * stepX,
		y: toY(value),
	}));

	const linePath = coords
		.map(
			(point, index) =>
				`${index === 0 ? "M" : "L"} ${formatCoord(point.x)} ${formatCoord(point.y)}`,
		)
		.join(" ");

	const first = coords[0];
	const last = coords[coords.length - 1];
	const areaPath = `${linePath} L ${formatCoord(last.x)} ${formatCoord(bottomY)} L ${formatCoord(first.x)} ${formatCoord(bottomY)} Z`;

	return {
		linePath,
		areaPath,
		lastPoint: last,
	};
}

/**
 * Lightweight, zero-dependency SVG sparkline using semantic ZedDeck design tokens.
 */
export const Sparkline = memo(function Sparkline({
	data,
	label,
	min,
	max,
	tone = "neutral",
	showArea = true,
	showEndDot = false,
	height = 32,
	className,
}: SparklineProps) {
	const geometry = useMemo(() => buildSparklineGeometry(data, min, max), [data, min, max]);
	const toneStyle = TONE_CLASSES[tone];
	const baselineY = VIEWBOX_HEIGHT - PADDING_Y;

	return (
		<svg
			role="img"
			aria-label={label}
			viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
			preserveAspectRatio="none"
			height={height}
			className={cn("block w-full overflow-visible select-none", className)}
		>
			{geometry.linePath ? (
				<>
					{showArea ? <path d={geometry.areaPath} className={toneStyle.fill} /> : null}
					<path
						d={geometry.linePath}
						fill="none"
						strokeWidth={1.5}
						strokeLinecap="round"
						strokeLinejoin="round"
						vectorEffect="non-scaling-stroke"
						className={toneStyle.stroke}
					/>
					{showEndDot && geometry.lastPoint ? (
						<circle
							cx={geometry.lastPoint.x}
							cy={geometry.lastPoint.y}
							r={2.25}
							className={toneStyle.dot}
						/>
					) : null}
				</>
			) : (
				<line
					x1={PADDING_X}
					y1={baselineY}
					x2={VIEWBOX_WIDTH - PADDING_X}
					y2={baselineY}
					strokeWidth={1}
					strokeDasharray="3 3"
					vectorEffect="non-scaling-stroke"
					className="stroke-border"
				/>
			)}
		</svg>
	);
});
