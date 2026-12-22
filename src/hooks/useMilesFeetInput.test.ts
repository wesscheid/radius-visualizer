import { act, renderHook } from '@testing-library/react';
import { useMilesFeetInput } from './useMilesFeetInput';
import { imperialToMeters } from '../utils/format';

const setup = (initialMeters: number) => {
  const onChange = jest.fn();
  const utils = renderHook(
    ({ meters }: { meters: number }) => useMilesFeetInput(meters, onChange),
    { initialProps: { meters: initialMeters } }
  );
  return { onChange, ...utils };
};

test('derives miles/feet from stored meters', () => {
  const { result } = setup(imperialToMeters(5, 2500));
  expect(result.current.milesValue).toBe('5');
  expect(result.current.feetValue).toBe('2500');
});

test('decimal miles: 458.8 syncs feet to 4224 and totals exactly 458.8 mi', () => {
  const { result, onChange } = setup(imperialToMeters(5, 2500));

  act(() => result.current.onMilesChange('458'));
  act(() => result.current.onMilesChange('458.'));
  // Intermediate state is kept as typed, not fought.
  expect(result.current.milesValue).toBe('458.');

  act(() => result.current.onMilesChange('458.8'));
  expect(result.current.milesValue).toBe('458.8');
  expect(result.current.feetValue).toBe('4224'); // 0.8 mi
  const emittedMeters = onChange.mock.calls[onChange.mock.calls.length - 1][0];
  expect(emittedMeters).toBeCloseTo(imperialToMeters(458, 4224), 6);
  expect(emittedMeters).toBeCloseTo(imperialToMeters(458.8, 0), 6);

  // Blur normalizes to whole miles + remainder feet, same total.
  act(() => result.current.onBlur());
  expect(result.current.milesValue).toBe('458');
  expect(result.current.feetValue).toBe('4224');
});

test('whole-number miles keeps the existing feet component', () => {
  const { result, onChange } = setup(imperialToMeters(5, 2500));
  act(() => result.current.onMilesChange('6'));
  expect(result.current.feetValue).toBe('2500');
  expect(onChange.mock.calls[onChange.mock.calls.length - 1][0]).toBeCloseTo(
    imperialToMeters(6, 2500),
    6
  );
});

test('feet editing syncs miles and carries at 5280', () => {
  const { result, onChange } = setup(imperialToMeters(5, 2500));
  act(() => result.current.onFeetChange('6000'));
  expect(result.current.milesValue).toBe('6');
  expect(onChange.mock.calls[onChange.mock.calls.length - 1][0]).toBeCloseTo(
    imperialToMeters(5, 6000),
    6
  );
  act(() => result.current.onBlur());
  expect(result.current.milesValue).toBe('6');
  expect(result.current.feetValue).toBe('720');
});

test('empty input does not emit and blur reverts to the stored value', () => {
  const { result, onChange } = setup(imperialToMeters(5, 2500));
  act(() => result.current.onMilesChange(''));
  expect(result.current.milesValue).toBe('');
  expect(onChange).not.toHaveBeenCalled();
  act(() => result.current.onBlur());
  expect(result.current.milesValue).toBe('5');
  expect(result.current.feetValue).toBe('2500');
});

test('external changes resync when not editing', () => {
  const { result, rerender } = setup(imperialToMeters(5, 2500));
  rerender({ meters: imperialToMeters(2, 100) });
  expect(result.current.milesValue).toBe('2');
  expect(result.current.feetValue).toBe('100');
});
