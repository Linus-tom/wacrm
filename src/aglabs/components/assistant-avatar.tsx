"use client";

// AG LABS: the assistant's avatar, OpenBot style (geometry and plush from
// bloub, see src/aglabs/assistant/plush.ts). Plano is the outline in a
// solid color with the eyes cut out. Pelúcia is a tinted felt body with
// felt eye pads; until the body is painted the flat outline stands in.
// Still by default: the eyes move on hover (after a beat) and while the
// assistant thinks or works. Reads the account's look unless one is passed.
import { memo, useEffect, useId, useState } from "react";
import { cn } from "@/lib/utils";
import { useAssistant } from "@/aglabs/assistant/context";
import { FACES, PLUSH_FILES, SHAPE_PATHS, type Eye } from "@/aglabs/assistant/avatar-data";
import { normalizeLook, type AssistantLook } from "@/aglabs/assistant/look";
import { PLUSH_BASE, padPieces, readyBody, tintedBody } from "@/aglabs/assistant/plush";

export type AvatarState = "idle" | "thinking" | "working" | "done";

interface Props {
  /** Pixel size; also tunes the eyes, which grow a little on small avatars. */
  size?: number;
  /** Fill the parent instead of a fixed size (tiles). `size` still tunes the eyes. */
  fill?: boolean;
  state?: AvatarState;
  className?: string;
  /** Overrides the account's look, e.g. for previews. */
  look?: Partial<AssistantLook>;
  /** Decorative avatars next to the name skip the accessible label. */
  decorative?: boolean;
}

/** The body reaches ~115 units from the centre, its fringe a little more. */
const VIEW = 126;
/** Plush photos are framed on bloub's 316-unit viewBox. */
const PHOTO = 158;

export function AssistantAvatar({ look, ...rest }: Props) {
  const { profile } = useAssistant();
  const v = normalizeLook({ ...profile, ...look });
  return <AvatarArt name={v.name} shape={v.shape} eyes={v.eyes} color={v.color} finish={v.finish} {...rest} />;
}

// Primitive props so memo holds while parents re-render with fresh objects.
const AvatarArt = memo(function AvatarArt({
  name,
  shape,
  eyes,
  color,
  finish,
  size = 40,
  fill,
  state = "idle",
  className,
  decorative,
}: Omit<Props, "look"> & AssistantLook) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const plush = finish === "plush";
  const body = usePlushBody(plush ? PLUSH_FILES[shape] : null, color);
  const d = SHAPE_PATHS[shape];
  const face = FACES[shape][eyes];
  // bloub grows the face on small avatars so the eyes stay readable.
  const k = size <= 40 ? 1.3 : size <= 64 ? 1.12 : 1;

  return (
    <svg
      viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`}
      width={fill ? "100%" : size}
      height={fill ? "100%" : size}
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : name}
      className={cn("aglabs-avatar shrink-0 overflow-visible", `aglabs-avatar--${state}`, className)}
    >
      {plush ? (
        <>
          {body ? (
            <image href={body} x={-PHOTO} y={-PHOTO} width={PHOTO * 2} height={PHOTO * 2} />
          ) : (
            <path d={d} fill={color} />
          )}
          {face.map((eye, i) => (
            <EyeSpot key={i} eye={eye} k={k}>
              <Pad eye={eye} />
            </EyeSpot>
          ))}
        </>
      ) : (
        <>
          <defs>
            <mask id={`eyes-${uid}`} maskUnits="userSpaceOnUse" x={-PHOTO} y={-PHOTO} width={PHOTO * 2} height={PHOTO * 2}>
              <rect x={-PHOTO} y={-PHOTO} width={PHOTO * 2} height={PHOTO * 2} fill="#fff" />
              {face.map((eye, i) => (
                <EyeSpot key={i} eye={eye} k={k}>
                  <Capsule eye={eye} />
                </EyeSpot>
              ))}
            </mask>
          </defs>
          <path d={d} fill={color} mask={`url(#eyes-${uid})`} />
        </>
      )}
    </svg>
  );
});

/** Places an eye; the inner group is what blinks, around the eye's centre. */
function EyeSpot({ eye, k, children }: { eye: Eye; k: number; children: React.ReactNode }) {
  const [, , a, b, c, d, e, f] = eye;
  return (
    <g transform={`translate(${e} ${f})${k === 1 ? "" : ` scale(${k})`}`}>
      <g className="aglabs-avatar__eye">
        <g transform={`matrix(${a} ${b} ${c} ${d} 0 0)`}>{children}</g>
      </g>
    </g>
  );
}

function Capsule({ eye }: { eye: Eye }) {
  const [w, h] = eye;
  return <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={Math.min(w, h) / 2} fill="#000" />;
}

/** The felt pad in slices; slices add up (plus-lighter) so no seam shows. */
function Pad({ eye }: { eye: Eye }) {
  const pieces = padPieces(eye[0], eye[1]);
  const joined = pieces.length > 1;
  return (
    <g style={joined ? { isolation: "isolate" } : undefined}>
      {pieces.map((p, i) => (
        <svg
          key={i}
          x={p.x}
          y={p.y}
          width={p.w}
          height={p.h}
          viewBox={p.viewBox}
          preserveAspectRatio="none"
          style={joined ? { mixBlendMode: "plus-lighter" } : undefined}
        >
          <image href={`${PLUSH_BASE}/pad-${p.src}.webp`} width="1" height="1" preserveAspectRatio="none" />
        </svg>
      ))}
    </g>
  );
}

/** The tinted plush body, or null while it is painted (or for Plano). */
function usePlushBody(file: string | null, color: string): string | null {
  const [state, setState] = useState<{ key: string; url: string } | null>(null);
  const key = file ? `${file} ${color}` : "";
  useEffect(() => {
    if (!file) return;
    let live = true;
    tintedBody(file, color).then(
      (url) => live && setState({ key: `${file} ${color}`, url }),
      (err) => console.error("[aglabs/avatar] plush body failed", err)
    );
    return () => {
      live = false;
    };
  }, [file, color]);
  if (!file) return null;
  if (state?.key === key) return state.url;
  return readyBody(file, color);
}
