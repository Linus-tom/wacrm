"use client";

// AG LABS: the assistant's avatar. A shape, a solid color and blinking
// eyes, drawn in SVG (no images, no WebGL). "Pelúcia" adds a soft fur
// texture with an SVG filter on the body only; it is static, so the
// browser paints it once and the blink just moves the eyes.
// Reads the account's look unless one is passed (studio, onboarding).
import { useId } from "react";
import { cn } from "@/lib/utils";
import { useAssistant } from "@/aglabs/assistant/context";
import { shapeDef, type AssistantLook, type EyesId } from "@/aglabs/assistant/look";

export type AvatarState = "idle" | "thinking" | "working" | "done";

interface Props {
  size?: number;
  state?: AvatarState;
  className?: string;
  /** Overrides the account's look, e.g. for previews. */
  look?: Partial<AssistantLook>;
  /** Decorative avatars next to the name skip the accessible label. */
  decorative?: boolean;
}

export function AssistantAvatar({ size = 40, state = "idle", className, look, decorative }: Props) {
  const { profile } = useAssistant();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const shape = shapeDef(look?.shape ?? profile.shape);
  const color = look?.color ?? profile.color;
  const eyes = look?.eyes ?? profile.eyes;
  const name = look?.name ?? profile.name;
  const plush = (look?.finish ?? profile.finish) === "plush";
  // Fine fur reads as noise on tiny avatars, so they get less of it.
  const fur = size < 28 ? 3 : 6;

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : name}
      className={cn("aglabs-avatar shrink-0 overflow-visible", `aglabs-avatar--${state}`, className)}
    >
      {plush ? (
        <>
          <defs>
            <filter
              id={`fur-${uid}`}
              x="-12%"
              y="-12%"
              width="124%"
              height="124%"
              colorInterpolationFilters="sRGB"
            >
              <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="4" result="n" />
              <feDisplacementMap
                in="SourceGraphic"
                in2="n"
                scale={fur}
                xChannelSelector="R"
                yChannelSelector="G"
                result="fz"
              />
              <feColorMatrix in="n" type="saturate" values="0" result="g" />
              <feComponentTransfer in="g" result="g2">
                <feFuncR type="linear" slope="1.6" intercept="-0.3" />
                <feFuncG type="linear" slope="1.6" intercept="-0.3" />
                <feFuncB type="linear" slope="1.6" intercept="-0.3" />
              </feComponentTransfer>
              <feBlend in="g2" in2="fz" mode="soft-light" result="t" />
              <feComposite in="t" in2="fz" operator="in" />
            </filter>
            <radialGradient id={`shade-${uid}`} cx="38%" cy="30%" r="75%">
              <stop offset="0" stopColor="#fff" stopOpacity={0.35} />
              <stop offset="0.55" stopColor="#fff" stopOpacity={0} />
              <stop offset="1" stopColor="#000" stopOpacity={0.28} />
            </radialGradient>
          </defs>
          <g filter={`url(#fur-${uid})`}>
            <path d={shape.d} fill={color} />
            <path d={shape.d} fill={`url(#shade-${uid})`} />
          </g>
        </>
      ) : (
        <path d={shape.d} fill={color} />
      )}
      <g className="aglabs-avatar__eyes">
        <Eye kind={eyes} x={50 - shape.eyeDx} y={shape.eyeY} side={-1} />
        <Eye kind={eyes} x={50 + shape.eyeDx} y={shape.eyeY} side={1} />
      </g>
    </svg>
  );
}

function Eye({ kind, x, y, side }: { kind: EyesId; x: number; y: number; side: -1 | 1 }) {
  switch (kind) {
    case "round":
      return <circle cx={x} cy={y} r={6} fill="#fff" />;
    case "dots":
      return <circle cx={x} cy={y} r={3.8} fill="#fff" />;
    case "tall":
      return <rect x={x - 5.5} y={y - 14} width={11} height={28} rx={5.5} fill="#fff" />;
    case "wide":
      return (
        <>
          <circle cx={x} cy={y} r={8.5} fill="#fff" />
          <circle cx={x + 1} cy={y + 1} r={4} fill="#1F2937" />
        </>
      );
    case "curious":
      return side < 0 ? (
        <rect x={x - 4} y={y - 8} width={8} height={16} rx={4} fill="#fff" />
      ) : (
        <rect x={x - 5.5} y={y - 13} width={11} height={26} rx={5.5} fill="#fff" />
      );
    case "focused":
      return (
        <rect
          x={x - 7.5}
          y={y - 3}
          width={15}
          height={6}
          rx={3}
          fill="#fff"
          transform={`rotate(${side * 14} ${x} ${y})`}
        />
      );
    case "happy":
      return (
        <path
          d={`M${x - 7} ${y + 3}Q${x} ${y - 8} ${x + 7} ${y + 3}`}
          fill="none"
          stroke="#fff"
          strokeWidth={5.5}
          strokeLinecap="round"
        />
      );
    case "sleepy":
      return <rect x={x - 7} y={y - 2.5} width={14} height={5} rx={2.5} fill="#fff" />;
    case "oval":
    default:
      return <rect x={x - 4.5} y={y - 11} width={9} height={22} rx={4.5} fill="#fff" />;
  }
}
