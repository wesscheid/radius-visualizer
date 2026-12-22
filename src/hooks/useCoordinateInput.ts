import { useEffect, useRef, useState } from 'react';

/**
 * Text editor for a single coordinate (latitude or longitude).
 *
 * The previous fields were controlled `type="number"` inputs whose value
 * was the stored number and whose onChange fed parseFloat straight to
 * Firestore. Select-all-and-retype broke: intermediate states ("", "-",
 * "29.") parsed to NaN or a truncated number, the controlled value
 * snapped back, and the minus sign / decimal point were eaten — retyping
 * 29.95 ended at lat 95, -90.07 at lng +7, and clearing a field wrote
 * NaN. (A number input also reports "-" as "" in browsers, so the raw
 * text can't even be recovered; callers should use type="text" with
 * inputMode="decimal".)
 *
 * Semantics, mirroring useMilesFeetInput:
 * - The draft is held locally and shown exactly as typed, including
 *   intermediate states ("-", "29.", "-90.0", "").
 * - Only a finite, in-range number is emitted. Empty/invalid/out-of-range
 *   drafts emit nothing, so NaN and e.g. latitude 95 never reach storage.
 * - On blur a valid draft normalizes ("-90.0" -> "-90"); an empty,
 *   invalid, or out-of-range draft reverts to the last stored value.
 * - External changes (map drag, location search, selecting another
 *   radius) resync the field when it isn't being edited; our own edit
 *   echoing back through the store/Firestore doesn't fight the draft.
 */
export function useCoordinateInput(
  value: number,
  min: number,
  max: number,
  onChange: (value: number) => void
) {
  const [draft, setDraft] = useState<string | null>(null);
  const editingRef = useRef(false);
  const lastEmittedRef = useRef<number | null>(null);

  const displayValue = draft ?? String(value);

  useEffect(() => {
    if (editingRef.current) return;
    if (lastEmittedRef.current !== null && value === lastEmittedRef.current) {
      // Our own edit echoing back; keep the (normalized) draft.
      return;
    }
    setDraft(null);
    lastEmittedRef.current = null;
  }, [value]);

  const parseDraft = (raw: string): number | null => {
    const trimmed = raw.trim();
    // Digits with optional leading minus and one decimal point; at least
    // one digit required ("-", ".", "-." are intermediate states only).
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
    return parsed;
  };

  const onInputChange = (raw: string) => {
    editingRef.current = true;
    setDraft(raw);
    const parsed = parseDraft(raw);
    if (parsed === null) return;
    lastEmittedRef.current = parsed;
    onChange(parsed);
  };

  const onBlur = () => {
    editingRef.current = false;
    if (draft === null) return;
    const parsed = parseDraft(draft);
    if (parsed === null) {
      // Nothing valid to keep; revert to the stored value.
      setDraft(null);
      lastEmittedRef.current = null;
      return;
    }
    setDraft(String(parsed));
  };

  return { value: displayValue, onChange: onInputChange, onBlur };
}
