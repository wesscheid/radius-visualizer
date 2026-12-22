import { useCallback, useEffect, useRef, useState } from 'react';
import { FEET_IN_MILE, METERS_TO_FEET, metersToImperial } from '../utils/format';

/**
 * Two-field (miles + feet) editor for a distance stored in meters.
 *
 * Semantics:
 * - Typing a decimal in Miles (e.g. "458.8") means that exact total distance:
 *   458.8 mi, and Feet updates to the fractional part (0.8 mi = 4224 ft).
 * - Typing a whole number in Miles keeps the existing Feet component
 *   (the previous behavior), so tweaking miles doesn't discard feet.
 * - Typing in Feet keeps the whole-miles component; feet >= 5280 carries
 *   into Miles.
 * - Intermediate states ("458.", "", ".") are kept as typed and never
 *   fought by the controlled value. Empty/invalid input doesn't emit;
 *   on blur the pair normalizes to whole miles + remainder feet
 *   (458.8 mi -> Miles 458, Feet 4224), preserving the total.
 *
 * Drafts are held locally so typing isn't disturbed by the parent value
 * updating asynchronously (e.g. a Firestore round-trip). External changes
 * (slider, selecting another radius) resync the fields when not editing.
 */
export function useMilesFeetInput(
  totalMeters: number,
  onChangeMeters: (meters: number) => void
) {
  const [milesDraft, setMilesDraft] = useState<string | null>(null);
  const [feetDraft, setFeetDraft] = useState<string | null>(null);

  // Which field is being edited, and the component preserved while editing
  // it (feet when editing miles, whole miles when editing feet). Captured
  // on the first keystroke of an edit session so carrying feet into miles
  // mid-typing can't double-count.
  const editingFieldRef = useRef<'miles' | 'feet' | null>(null);
  const preservedComponentRef = useRef(0);
  const dirtyRef = useRef(false);
  const lastTotalFeetRef = useRef<number | null>(null);
  const lastEmittedMetersRef = useRef<number | null>(null);

  const derived = metersToImperial(totalMeters);
  const milesValue = milesDraft ?? String(derived.miles);
  const feetValue = feetDraft ?? String(derived.feet);

  // Resync from the parent value when it changes for a reason other than
  // our own edit echoing back.
  useEffect(() => {
    if (editingFieldRef.current) return;
    if (
      lastEmittedMetersRef.current !== null &&
      Math.abs(totalMeters - lastEmittedMetersRef.current) < 0.01
    ) {
      return;
    }
    setMilesDraft(null);
    setFeetDraft(null);
    lastTotalFeetRef.current = null;
    lastEmittedMetersRef.current = null;
  }, [totalMeters]);

  const reset = useCallback(() => {
    setMilesDraft(null);
    setFeetDraft(null);
    editingFieldRef.current = null;
    dirtyRef.current = false;
    lastTotalFeetRef.current = null;
    lastEmittedMetersRef.current = null;
  }, []);

  const emit = (totalFeet: number) => {
    const meters = totalFeet / METERS_TO_FEET;
    lastTotalFeetRef.current = totalFeet;
    lastEmittedMetersRef.current = meters;
    onChangeMeters(meters);
  };

  const beginEditing = (field: 'miles' | 'feet') => {
    if (editingFieldRef.current === field) return;
    editingFieldRef.current = field;
    // Capture the preserved component from what's currently displayed,
    // which may be a normalized draft whose parent echo hasn't landed yet.
    preservedComponentRef.current =
      field === 'miles'
        ? parseFloat(feetValue) || 0
        : parseFloat(milesValue) || 0;
  };

  const parseDraft = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '.' || trimmed === '-') return null;
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value < 0) return null;
    return value;
  };

  const formatFeet = (feet: number) => String(parseFloat(feet.toFixed(2)));

  const onMilesChange = (raw: string) => {
    beginEditing('miles');
    dirtyRef.current = true;
    setMilesDraft(raw);

    const value = parseDraft(raw);
    if (value === null) return;

    if (raw.includes('.')) {
      // Decimal miles = exact total distance; feet shows the fraction.
      const totalFeet = value * FEET_IN_MILE;
      setFeetDraft(formatFeet(totalFeet - Math.floor(value) * FEET_IN_MILE));
      emit(totalFeet);
    } else {
      const preservedFeet = preservedComponentRef.current;
      setFeetDraft(formatFeet(preservedFeet));
      emit(value * FEET_IN_MILE + preservedFeet);
    }
  };

  const onFeetChange = (raw: string) => {
    beginEditing('feet');
    dirtyRef.current = true;
    setFeetDraft(raw);

    const value = parseDraft(raw);
    if (value === null) return;

    const totalFeet = preservedComponentRef.current * FEET_IN_MILE + value;
    setMilesDraft(String(Math.floor(totalFeet / FEET_IN_MILE)));
    emit(totalFeet);
  };

  const onBlur = () => {
    editingFieldRef.current = null;
    if (!dirtyRef.current) return;
    dirtyRef.current = false;

    const totalFeet = lastTotalFeetRef.current;
    if (totalFeet === null) {
      // Nothing valid was entered this session; revert to the stored value.
      setMilesDraft(null);
      setFeetDraft(null);
      return;
    }
    // Normalize to whole miles + remainder feet, preserving the total.
    let wholeMiles = Math.floor(totalFeet / FEET_IN_MILE);
    let remainderFeet = Math.round(totalFeet - wholeMiles * FEET_IN_MILE);
    if (remainderFeet >= FEET_IN_MILE) {
      wholeMiles += 1;
      remainderFeet -= FEET_IN_MILE;
    }
    setMilesDraft(String(wholeMiles));
    setFeetDraft(String(remainderFeet));
  };

  return { milesValue, feetValue, onMilesChange, onFeetChange, onBlur, reset };
}
