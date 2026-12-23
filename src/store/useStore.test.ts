import { useStore, Radius, MAX_RADIUS_METERS } from './useStore';
import { imperialToMeters } from '../utils/format';

// uuid v13 ships ESM that CRA's jest transform ignores in node_modules.
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));
jest.mock('../firebase', () => ({ db: {} }));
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
  radius: imperialToMeters(458.8, 0),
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
  useStore.setState({ radii: [{ ...radius }], groups: [], selectedRadiusId: 'r1' });
});

test('store guard rejects 0 / negative / NaN / infinite / absurd radius', async () => {
  const { updateRadius } = useStore.getState();
  for (const bad of [0, -5, NaN, Infinity, -Infinity, MAX_RADIUS_METERS + 1, 1e308]) {
    await updateRadius('r1', { radius: bad });
    expect(useStore.getState().radii[0].radius).toBe(radius.radius);
  }
});

test('store guard accepts 458.8 mi and other valid radii', async () => {
  const { updateRadius } = useStore.getState();
  await updateRadius('r1', { radius: imperialToMeters(458.8, 0) });
  expect(useStore.getState().radii[0].radius).toBeCloseTo(imperialToMeters(458.8, 0), 6);
  await updateRadius('r1', { radius: 100 });
  expect(useStore.getState().radii[0].radius).toBe(100);
});

test('store guard rejects invalid hybrid bounds and min > max', async () => {
  const { updateRadius } = useStore.getState();
  await updateRadius('r1', { radiusMin: 1000, radiusMax: 2000 });
  expect(useStore.getState().radii[0].radiusMin).toBe(1000);
  expect(useStore.getState().radii[0].radiusMax).toBe(2000);

  // Invalid values dropped.
  await updateRadius('r1', { radiusMin: NaN });
  expect(useStore.getState().radii[0].radiusMin).toBe(1000);
  await updateRadius('r1', { radiusMax: 0 });
  expect(useStore.getState().radii[0].radiusMax).toBe(2000);

  // Out-of-order pair dropped, stored range untouched.
  await updateRadius('r1', { radiusMin: 3000 });
  expect(useStore.getState().radii[0].radiusMin).toBe(1000);
  await updateRadius('r1', { radiusMax: 500 });
  expect(useStore.getState().radii[0].radiusMax).toBe(2000);
  await updateRadius('r1', { radiusMin: 5000, radiusMax: 4000 });
  expect(useStore.getState().radii[0].radiusMin).toBe(1000);
  expect(useStore.getState().radii[0].radiusMax).toBe(2000);
});

test('explicit undefined clears hybrid range', async () => {
  const { updateRadius } = useStore.getState();
  await updateRadius('r1', { radiusMin: 1000, radiusMax: 2000 });
  await updateRadius('r1', { radiusMin: undefined, radiusMax: undefined });
  expect(useStore.getState().radii[0].radiusMin).toBeUndefined();
  expect(useStore.getState().radii[0].radiusMax).toBeUndefined();
});

test('addRadius falls back to defaults for invalid distances', async () => {
  const { addRadius } = useStore.getState();
  await addRadius(29.95, -90.07, undefined, { radius: NaN, radiusMin: 5000, radiusMax: 100 });
  const added = useStore.getState().radii[1];
  expect(added.radius).toBeCloseTo(8046.72, 6);
  expect(added.radiusMin).toBeUndefined();
  expect(added.radiusMax).toBeUndefined();
});

test('duplicateRadius copies with a new id and " copy" name', async () => {
  await useStore.getState().duplicateRadius('r1');
  const radii = useStore.getState().radii;
  expect(radii.length).toBe(2);
  expect(radii[1].id).not.toBe('r1');
  expect(radii[1].name).toBe('Location 13 copy');
  expect(radii[1].radius).toBe(radius.radius);
});

test('removeRadius deselects immediately', async () => {
  await useStore.getState().removeRadius('r1');
  expect(useStore.getState().radii.length).toBe(0);
  expect(useStore.getState().selectedRadiusId).toBeNull();
});
