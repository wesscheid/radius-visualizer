import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import Sidebar from './Sidebar';
import { useStore, Radius, Group } from '../store/useStore';
import { imperialToMeters } from '../utils/format';
import { signInWithPopup } from 'firebase/auth';
import { auth } from '../firebase';

// uuid v13 ships ESM that CRA's jest transform ignores in node_modules.
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));
jest.mock('../firebase', () => ({
  auth: { currentUser: null, signOut: jest.fn() },
  googleProvider: {},
}));
const mockUseAuthState = jest.fn(() => [null, false] as any[]);
jest.mock('react-firebase-hooks/auth', () => ({
  useAuthState: () => mockUseAuthState(),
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
  jest.clearAllMocks();
  mockUseAuthState.mockReturnValue([null, false]);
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

// --- Batch A: auth confirms, delete safety, slider/hybrid guards ---

const group: Group = {
  id: 'g1',
  name: 'Test Group',
  color: '#10B981',
  visible: true,
};

test('guest Login with Google warns guest locations will be lost; cancel stays guest', () => {
  mockUseAuthState.mockReturnValue([{ uid: 'guest1', isAnonymous: true }, false]);
  const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
  render(<Sidebar />);

  fireEvent.click(screen.getByRole('button', { name: /Login with Google/ }));

  expect(confirmSpy).toHaveBeenCalledWith(
    expect.stringContaining('1 guest location')
  );
  expect(confirmSpy).toHaveBeenCalledWith(
    expect.stringContaining('Save Data (Link Google)')
  );
  expect(signInWithPopup).not.toHaveBeenCalled();
  confirmSpy.mockRestore();
});

test('guest Login proceeds after confirming the warning', () => {
  mockUseAuthState.mockReturnValue([{ uid: 'guest1', isAnonymous: true }, false]);
  const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
  (signInWithPopup as jest.Mock).mockResolvedValue({});
  render(<Sidebar />);

  fireEvent.click(screen.getByRole('button', { name: /Login with Google/ }));

  expect(signInWithPopup).toHaveBeenCalled();
  confirmSpy.mockRestore();
});

test('sign out asks for confirmation and cancel keeps the session', () => {
  mockUseAuthState.mockReturnValue([
    { uid: 'u1', isAnonymous: false, email: 'wes@example.com', displayName: 'Wes' },
    false,
  ]);
  const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
  render(<Sidebar />);

  fireEvent.click(screen.getByRole('button', { name: /Sign Out/ }));

  expect(confirmSpy).toHaveBeenCalledWith(
    expect.stringContaining('when you sign back in')
  );
  expect(auth.signOut).not.toHaveBeenCalled();
  confirmSpy.mockRestore();
});

test('delete from edit panel confirms by name; cancel keeps, confirm deletes grouped location', () => {
  useStore.setState({
    radii: [{ ...radius, groupId: 'g1' }],
    groups: [group],
    selectedRadiusId: 'r1',
  });
  const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);
  render(<Sidebar />);

  // Desktop + mobile edit panels both offer Delete.
  const deleteButtons = screen.getAllByRole('button', { name: 'Delete Location' });
  expect(deleteButtons.length).toBe(2);

  fireEvent.click(deleteButtons[0]);
  expect(confirmSpy).toHaveBeenCalledWith(
    expect.stringContaining('Delete "Location 13"?')
  );
  expect(useStore.getState().radii.length).toBe(1);

  confirmSpy.mockReturnValue(true);
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete Location' })[0]);
  expect(useStore.getState().radii.length).toBe(0);
  expect(useStore.getState().selectedRadiusId).toBeNull();
  confirmSpy.mockRestore();
});

test('grouped row has eye/trash; group delete confirms and ungroups instead of deleting locations', () => {
  useStore.setState({
    radii: [{ ...radius, groupId: 'g1' }],
    groups: [group],
    selectedRadiusId: null,
  });
  const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
  render(<Sidebar />);

  expect(screen.getByRole('button', { name: 'Delete Location 13' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Toggle visibility of Location 13' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Delete group Test Group' }));
  expect(confirmSpy).toHaveBeenCalledWith(
    expect.stringContaining('become ungrouped')
  );
  expect(useStore.getState().groups.length).toBe(0);
  expect(useStore.getState().radii.length).toBe(1);
  expect(useStore.getState().radii[0].groupId).toBeNull();
  confirmSpy.mockRestore();
});

test('duplicate button copies the location', () => {
  render(<Sidebar />);
  fireEvent.click(screen.getAllByRole('button', { name: 'Duplicate' })[0]);
  const radii = useStore.getState().radii;
  expect(radii.length).toBe(2);
  expect(radii[1].name).toBe('Location 13 copy');
  expect(radii[1].radius).toBe(radius.radius);
});

test('slider range covers a 458.8 mi radius so a nudge cannot snap it to ~50 mi', () => {
  const big = imperialToMeters(458.8, 0);
  useStore.setState({ radii: [{ ...radius, radius: big }] });
  render(<Sidebar />);

  const slider = screen.getAllByLabelText('Radius Adjuster')[0] as HTMLInputElement;
  expect(Number(slider.max)).toBeGreaterThan(big);
  expect(Number(slider.value)).toBeCloseTo(big, -3);

  // A nudge to the slider's own max stays in the same ballpark,
  // nowhere near the old 80,467 m cap.
  fireEvent.change(slider, { target: { value: slider.max } });
  expect(useStore.getState().radii[0].radius).toBeGreaterThan(big);
});

test('hybrid mode initializes stored min/max and first edit writes both bounds', () => {
  useStore.setState({ locatingMode: 'hybrid' });
  render(<Sidebar />);

  // Mounting the edit panel in hybrid mode persists derived bounds.
  let stored = useStore.getState().radii[0];
  expect(stored.radiusMin).toBeCloseTo(radius.radius * 0.8, 6);
  expect(stored.radiusMax).toBeCloseTo(radius.radius * 1.2, 6);

  const minMiles = screen.getAllByLabelText('Min miles')[0] as HTMLInputElement;
  fireEvent.change(minMiles, { target: { value: '5.0' } });

  stored = useStore.getState().radii[0];
  expect(stored.radiusMin).toBeCloseTo(imperialToMeters(5, 0), 6);
  expect(stored.radiusMax).toBeCloseTo(radius.radius * 1.2, 6);
});

test('hybrid min above max is not saved, shows an error, and reverts on blur', () => {
  useStore.setState({ locatingMode: 'hybrid' });
  render(<Sidebar />);
  const before = useStore.getState().radii[0].radiusMin;

  const minMiles = screen.getAllByLabelText('Min miles')[0] as HTMLInputElement;
  fireEvent.change(minMiles, { target: { value: '99.0' } });

  expect(useStore.getState().radii[0].radiusMin).toBe(before);
  expect(screen.getAllByRole('alert')[0].textContent).toContain('not saved');

  fireEvent.blur(minMiles);
  expect(useStore.getState().radii[0].radiusMin).toBe(before);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('editing standard radius clears stored hybrid range (no stale resurrection)', async () => {
  useStore.setState({
    radii: [{ ...radius, radiusMin: 1000, radiusMax: 2000 }],
  });
  render(<Sidebar />);
  const milesInput = screen.getAllByLabelText('Miles')[0] as HTMLInputElement;
  fireEvent.change(milesInput, { target: { value: '10.0' } });
  const stored = useStore.getState().radii[0];
  expect(stored.radius).toBeCloseTo(imperialToMeters(10, 0), 6);
  expect(stored.radiusMin).toBeUndefined();
  expect(stored.radiusMax).toBeUndefined();
});
