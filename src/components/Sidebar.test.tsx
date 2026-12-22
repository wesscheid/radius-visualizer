import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Sidebar from './Sidebar';
import { useStore, Radius } from '../store/useStore';
import { imperialToMeters } from '../utils/format';

// uuid v13 ships ESM that CRA's jest transform ignores in node_modules.
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));
jest.mock('../firebase', () => ({
  auth: { currentUser: null },
  googleProvider: {},
}));
jest.mock('react-firebase-hooks/auth', () => ({
  useAuthState: () => [null, false],
}));
jest.mock('firebase/auth', () => ({
  linkWithPopup: jest.fn(),
  signInWithPopup: jest.fn(),
}));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(),
  setDoc: jest.fn(),
  deleteDoc: jest.fn(),
  writeBatch: jest.fn(),
}));

const radius: Radius = {
  id: 'r1',
  name: 'Location 13',
  lat: 29.977921,
  lng: -90.06547,
  radius: imperialToMeters(5, 2500),
  color: '#3B82F6',
  opacity: 0.3,
  visible: true,
  borderStyle: 'solid',
  fill: true,
  outline: true,
  groupId: null,
  notes: '',
};

beforeEach(() => {
  useStore.setState({
    radii: [radius],
    groups: [],
    selectedRadiusId: 'r1',
    sidebarOpen: true,
    locatingMode: 'standard',
    intersections: [],
  });
});

test('desktop edit panel is height-capped and scrolls internally', () => {
  const { container } = render(<Sidebar />);
  // The desktop wrapper (hidden on mobile) must bound its height and
  // scroll, otherwise the tall form overflows the sidebar/viewport and
  // the bottom fields are unreachable.
  const wrapper = container.querySelector('.md\\:max-h-\\[60\\%\\]');
  expect(wrapper).not.toBeNull();
  expect(wrapper!.className).toContain('min-h-0');
  // The form scrolls in an inner area below the always-visible header.
  const scroller = wrapper!.querySelector('.overflow-y-auto');
  expect(scroller).not.toBeNull();
  expect(scroller!.className).toContain('min-h-0');
  // Bottom-of-form fields exist inside the scrollable area.
  expect(scroller!.querySelector('[aria-label="Miles"]')).not.toBeNull();
  expect(scroller!.querySelector('[aria-label="Feet"]')).not.toBeNull();
});

test('desktop Done button dismisses the edit panel and keeps live edits', () => {
  render(<Sidebar />);
  // EditPanel renders for both desktop and mobile; desktop is first.
  const milesInput = screen.getAllByLabelText('Miles')[0] as HTMLInputElement;
  fireEvent.change(milesInput, { target: { value: '458.8' } });
  expect(useStore.getState().radii[0].radius).toBeCloseTo(
    imperialToMeters(458.8, 0),
    6
  );

  const doneButtons = screen.getAllByRole('button', { name: 'Done' });
  expect(doneButtons.length).toBe(2); // desktop header + mobile sheet
  fireEvent.click(doneButtons[0]);

  // Deselected: panel gone, edit kept (edits save live on change).
  expect(useStore.getState().selectedRadiusId).toBeNull();
  expect(screen.queryByLabelText('Miles')).toBeNull();
  expect(useStore.getState().radii[0].radius).toBeCloseTo(
    imperialToMeters(458.8, 0),
    6
  );
});

test('typing 458.8 miles syncs feet to 4224 and stores 458.8 mi in meters', () => {
  render(<Sidebar />);
  // EditPanel renders for both desktop and mobile; desktop is first.
  const milesInput = screen.getAllByLabelText('Miles')[0] as HTMLInputElement;
  const feetInput = screen.getAllByLabelText('Feet')[0] as HTMLInputElement;
  expect(milesInput.value).toBe('5');
  expect(feetInput.value).toBe('2500');
  expect(milesInput.step).toBe('any');

  fireEvent.change(milesInput, { target: { value: '458.8' } });

  expect(milesInput.value).toBe('458.8');
  expect(feetInput.value).toBe('4224');
  expect(useStore.getState().radii[0].radius).toBeCloseTo(
    imperialToMeters(458.8, 0),
    6
  );

  fireEvent.blur(milesInput);
  expect(milesInput.value).toBe('458');
  expect(feetInput.value).toBe('4224');
});

const typeInto = (input: HTMLInputElement, values: string[]) => {
  values.forEach((v) => fireEvent.change(input, { target: { value: v } }));
};

test('clear-and-retype latitude 29.95 stores exactly 29.95 (not 95)', () => {
  render(<Sidebar />);
  const latInput = screen.getAllByLabelText('Latitude')[0] as HTMLInputElement;
  expect(latInput.value).toBe('29.977921');
  typeInto(latInput, ['', '2', '29', '29.', '29.9', '29.95']);
  expect(latInput.value).toBe('29.95');
  expect(useStore.getState().radii[0].lat).toBe(29.95);
});

test('clear-and-retype longitude -90.07 stores exactly -90.07 (not +7)', () => {
  render(<Sidebar />);
  const lngInput = screen.getAllByLabelText('Longitude')[0] as HTMLInputElement;
  expect(lngInput.value).toBe('-90.06547');
  typeInto(lngInput, ['', '-', '-9', '-90', '-90.', '-90.0', '-90.07']);
  expect(lngInput.value).toBe('-90.07');
  expect(useStore.getState().radii[0].lng).toBe(-90.07);
});

test('clearing latitude writes no NaN and blur reverts to stored value', () => {
  render(<Sidebar />);
  const latInput = screen.getAllByLabelText('Latitude')[0] as HTMLInputElement;
  typeInto(latInput, ['']);
  expect(latInput.value).toBe('');
  expect(useStore.getState().radii[0].lat).toBe(29.977921);
  fireEvent.blur(latInput);
  expect(latInput.value).toBe('29.977921');
  expect(useStore.getState().radii[0].lat).toBe(29.977921);
});
