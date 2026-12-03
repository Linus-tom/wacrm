// ============================================================
// Interactive message payload — shared shape + validation.
//
// The persisted, round-trippable representation of a WhatsApp
// interactive message (reply buttons or a list). This is the single
// source of truth used by:
//   - the inbox composer + automation "send interactive" builders,
//   - the send-message core + automation engine (send + persist),
//   - the message bubble + preview (render),
//   - quick replies (store an interactive snippet).
//
// The field names (`id`/`title`/`description` on buttons/rows) match
// `meta-api.ts`'s `InteractiveButton` / `InteractiveListRow` /
// `InteractiveListSection` on purpose, so a payload maps straight onto
// the Meta send args with no translation.
//
// `validateInteractivePayload` mirrors the throws already inside the
// meta-api senders, but returns a result object so callers (API routes,
// activation checks) can surface a clean error to the user *before* the
// network call rather than turning a bad payload into a 400 from Meta
// mid-conversation.
// ============================================================

import { INTERACTIVE_LIMITS } from './meta-api'
import { getT } from '@/lib/i18n/translate' // AG LABS

// AG LABS: these errors reach people (the builder, toasts and API
// replies), so they come from the catalogue instead of fixed English.
const te = getT('Interactive.errors')

export interface InteractiveButton {
  /** Stable id echoed back in the webhook when tapped. */
  id: string
  /** Visible label (≤ 20 chars per Meta). */
  title: string
}

export interface InteractiveButtonsPayload {
  kind: 'buttons'
  /** Body text shown above the buttons (≤ 1024 chars). */
  body: string
  /** Optional plain-text header (≤ 60 chars). */
  header?: string
  /** Optional grey footer line (≤ 60 chars). */
  footer?: string
  /** 1–3 buttons. */
  buttons: InteractiveButton[]
}

export interface InteractiveListRow {
  /** Stable id echoed back in the webhook when selected. */
  id: string
  /** Row title (≤ 24 chars per Meta). */
  title: string
  /** Optional secondary line (≤ 72 chars). */
  description?: string
}

export interface InteractiveListSection {
  /** Optional section header shown above its rows. */
  title?: string
  rows: InteractiveListRow[]
}

export interface InteractiveListPayload {
  kind: 'list'
  body: string
  header?: string
  footer?: string
  /** Label of the tap-to-expand button on the message bubble (≤ 20 chars). */
  button_label: string
  /** 1–10 rows TOTAL across all sections. */
  sections: InteractiveListSection[]
}

export type InteractiveMessagePayload =
  | InteractiveButtonsPayload
  | InteractiveListPayload

export type InteractiveValidation =
  | { ok: true }
  | { ok: false; error: string }

function ok(): InteractiveValidation {
  return { ok: true }
}
function fail(error: string): InteractiveValidation {
  return { ok: false, error }
}

function validateHeaderFooter(
  header: string | undefined,
  footer: string | undefined,
): InteractiveValidation {
  if (header && header.length > INTERACTIVE_LIMITS.headerTextMaxLength) {
    return fail(te('headerTooLong', { max: INTERACTIVE_LIMITS.headerTextMaxLength }))
  }
  if (footer && footer.length > INTERACTIVE_LIMITS.footerMaxLength) {
    return fail(te('footerTooLong', { max: INTERACTIVE_LIMITS.footerMaxLength }))
  }
  return ok()
}

/**
 * Validate an interactive payload against Meta's hard limits + our
 * structural rules (non-empty ids/titles, unique ids). Returns a result
 * object rather than throwing so API routes can map it to a 400 with a
 * user-facing message.
 *
 * `unknown` in, narrowed here, so it's safe to call straight on a parsed
 * request body.
 */
export function validateInteractivePayload(
  payload: unknown,
): InteractiveValidation {
  if (!payload || typeof payload !== 'object') {
    return fail(te('payloadRequired'))
  }
  const p = payload as Partial<InteractiveMessagePayload>

  if (typeof p.body !== 'string' || p.body.trim() === '') {
    return fail(te('bodyRequired'))
  }
  if (p.body.length > INTERACTIVE_LIMITS.bodyMaxLength) {
    return fail(te('bodyTooLong', { max: INTERACTIVE_LIMITS.bodyMaxLength }))
  }
  const hf = validateHeaderFooter(p.header, p.footer)
  if (!hf.ok) return hf

  if (p.kind === 'buttons') {
    const buttons = (p as InteractiveButtonsPayload).buttons
    if (!Array.isArray(buttons) || buttons.length < 1) {
      return fail(te('buttonsRequired'))
    }
    if (buttons.length > INTERACTIVE_LIMITS.maxButtons) {
      return fail(te('tooManyButtons', { max: INTERACTIVE_LIMITS.maxButtons }))
    }
    const seen = new Set<string>()
    for (const b of buttons) {
      if (!b || typeof b.id !== 'string' || b.id.trim() === '') {
        return fail(te('buttonIdRequired'))
      }
      if (seen.has(b.id)) {
        return fail(te('duplicateButtonId', { id: b.id }))
      }
      seen.add(b.id)
      if (typeof b.title !== 'string' || b.title.trim() === '') {
        return fail(te('buttonLabelRequired'))
      }
      if (b.title.length > INTERACTIVE_LIMITS.buttonTitleMaxLength) {
        return fail(te('buttonLabelTooLong', { title: b.title, max: INTERACTIVE_LIMITS.buttonTitleMaxLength }))
      }
    }
    return ok()
  }

  if (p.kind === 'list') {
    const list = p as InteractiveListPayload
    if (
      typeof list.button_label !== 'string' ||
      list.button_label.trim() === ''
    ) {
      return fail(te('listButtonRequired'))
    }
    if (list.button_label.length > INTERACTIVE_LIMITS.buttonTitleMaxLength) {
      return fail(te('listButtonTooLong', { max: INTERACTIVE_LIMITS.buttonTitleMaxLength }))
    }
    if (!Array.isArray(list.sections) || list.sections.length < 1) {
      return fail(te('sectionsRequired'))
    }
    if (list.sections.length > INTERACTIVE_LIMITS.maxListSections) {
      return fail(te('tooManySections', { max: INTERACTIVE_LIMITS.maxListSections }))
    }
    const seen = new Set<string>()
    let total = 0
    for (const section of list.sections) {
      if (!section || !Array.isArray(section.rows)) {
        return fail(te('sectionRowsRequired'))
      }
      for (const row of section.rows) {
        total++
        if (!row || typeof row.id !== 'string' || row.id.trim() === '') {
          return fail(te('rowIdRequired'))
        }
        if (seen.has(row.id)) {
          return fail(te('duplicateRowId', { id: row.id }))
        }
        seen.add(row.id)
        if (typeof row.title !== 'string' || row.title.trim() === '') {
          return fail(te('rowTitleRequired'))
        }
        if (row.title.length > INTERACTIVE_LIMITS.listRowTitleMaxLength) {
          return fail(te('rowTitleTooLong', { title: row.title, max: INTERACTIVE_LIMITS.listRowTitleMaxLength }))
        }
        if (
          row.description &&
          row.description.length >
            INTERACTIVE_LIMITS.listRowDescriptionMaxLength
        ) {
          return fail(te('rowDescriptionTooLong', { max: INTERACTIVE_LIMITS.listRowDescriptionMaxLength }))
        }
      }
    }
    if (total < 1) return fail(te('rowsRequired'))
    if (total > INTERACTIVE_LIMITS.maxListRowsTotal) {
      return fail(te('tooManyRows', { max: INTERACTIVE_LIMITS.maxListRowsTotal }))
    }
    return ok()
  }

  return fail(te('kindInvalid'))
}

/**
 * Short single-line summary used for `conversations.last_message_text`
 * and quick-reply list rows — the body, trimmed, or a sensible fallback.
 */
export function interactivePayloadPreviewText(
  payload: InteractiveMessagePayload,
): string {
  const body = payload.body?.trim()
  if (body) return body
  return payload.kind === 'buttons' ? '[buttons]' : '[list]'
}
