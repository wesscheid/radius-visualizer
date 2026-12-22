import { act, renderHook } from '@testing-library/react';
import { useCoordinateInput } from './useCoordinateInput';

// Simulate clear-and-retype one keystroke at a time, the sequence that
// used to eat the minus/decimal: 29.95 -> lat 95, -90.07 -> lng +7.
const typeSequence = (
  result: { current: ReturnType<typeof useCoordinateInput> },
  values: string[]
) => {
  values.forEach((v) => act(() => result.current.onChange(v)));
};

test('retyping 29.95 from a cleared latitude field stores exactly 29.95', () => {
  const onChange = jest.fn();
  const { result } = renderHook(() =>
    useCoordinateInput(29.977921, -90, 90, onChange)
  );
  typeSequence(result, ['', '2', '29', '29.', '29.9', '29.95']);
  expect(result.current.value).toBe('29.95');
  expect(onChange).toHaveBeenLastCalledWith(29.95);
  expect(onChange.mock.calls.flat()).not.toContain(NaN);
});

test('retyping -90.07 from a cleared longitude field stores exactly -90.07', () => {
  const onChange = jest.fn();
  const { result } = renderHook(() =>
    useCoordinateInput(-90.06547, -180, 180, onChange)
  );
  typeSequence(result, ['', '-', '-9', '-90', '-90.', '-90.0', '-90.07']);
  expect(result.current.value).toBe('-90.07');
  expect(onChange).toHaveBeenLastCalledWith(-90.07);
  // The minus was never eaten: no positive value was ever emitted.
  expect(onChange.mock.calls.flat().every((v) => v <= 0)).toBe(true);
});

test('clearing a field emits nothing and blur reverts to the stored value', () => {
  const onChange = jest.fn();
  const { result } = renderHook(() =>
    useCoordinateInput(29.977921, -90, 90, onChange)
  );
  typeSequence(result, ['']);
  expect(result.current.value).toBe('');
  expect(onChange).not.toHaveBeenCalled();
  act(() => result.current.onBlur());
  expect(result.current.value).toBe('29.977921');
  expect(onChange).not.toHaveBeenCalled();
});

test('a lone minus emits nothing and blur reverts', () => {
  const onChange = jest.fn();
  const { result } = renderHook(() =>
    useCoordinateInput(-90.06547, -180, 180, onChange)
  );
  typeSequence(result, ['', '-']);
  expect(result.current.value).toBe('-');
  expect(onChange).not.toHaveBeenCalled();
  act(() => result.current.onBlur());
  expect(result.current.value).toBe('-90.06547');
});

test('out-of-range latitude is never emitted and blur reverts', () => {
  const onChange = jest.fn();
  const { result, rerender } = renderHook(
    ({ value }) => useCoordinateInput(value, -90, 90, onChange),
    { initialProps: { value: 29.977921 } }
  );
  typeSequence(result, ['', '9', '95']);
  // 9 (valid intermediate) emitted; 95 never was.
  expect(onChange.mock.calls.flat()).toEqual([9]);
  rerender({ value: 9 }); // store echo of the intermediate
  act(() => result.current.onBlur());
  expect(result.current.value).toBe('9');
});

test('external changes resync when not editing', () => {
  const onChange = jest.fn();
  const { result, rerender } = renderHook(
    ({ value }) => useCoordinateInput(value, -90, 90, onChange),
    { initialProps: { value: 29.977921 } }
  );
  rerender({ value: 30.1 }); // e.g. map drag / location search
  expect(result.current.value).toBe('30.1');
});
