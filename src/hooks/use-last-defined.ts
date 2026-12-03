import { useState } from "react";

/**
 * AG LABS: the value a dialog shows while it closes. Dialogs opened by
 * `open={item !== null}` clear `item` on close, and their text went
 * blank ("Excluir \"\"?") during the fade-out. This keeps the last
 * non-null value until a new one arrives.
 */
export function useLastDefined<T>(value: T | null | undefined): T | null {
  const [last, setLast] = useState<T | null>(value ?? null);
  if (value != null && value !== last) setLast(value);
  return value ?? last;
}
