import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthGuard } from './AuthGuard';
import { signInAnonymously } from 'firebase/auth';
import { onSnapshot } from 'firebase/firestore';

// uuid v13 ships ESM that CRA's jest transform ignores in node_modules.
jest.mock('uuid', () => ({ v4: () => 'test-uuid' }));
jest.mock('../firebase', () => ({ auth: {}, db: {} }));
const mockUseAuthState = jest.fn(() => [null, false, undefined] as any[]);
jest.mock('react-firebase-hooks/auth', () => ({
  useAuthState: () => mockUseAuthState(),
}));
jest.mock('firebase/auth', () => ({
  signInAnonymously: jest.fn(),
}));
jest.mock('firebase/firestore', () => ({
  collection: jest.fn(() => ({})),
  query: jest.fn(() => ({})),
  where: jest.fn(() => ({})),
  onSnapshot: jest.fn(() => () => {}),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockUseAuthState.mockReturnValue([null, false, undefined]);
  (onSnapshot as jest.Mock).mockImplementation(() => () => {});
});

test('anonymous sign-in failure shows error + retry instead of infinite spinner', async () => {
  (signInAnonymously as jest.Mock).mockRejectedValue(new Error('network down'));
  render(
    <AuthGuard>
      <div>app content</div>
    </AuthGuard>
  );

  await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
  expect(screen.getByText(/Couldn't start a session/)).toBeTruthy();
  expect(screen.getByText(/network down/)).toBeTruthy();
  expect(screen.queryByText('Loading session...')).toBeNull();
  expect(screen.queryByText('app content')).toBeNull();

  // Retry re-attempts anonymous sign-in.
  (signInAnonymously as jest.Mock).mockClear();
  (signInAnonymously as jest.Mock).mockResolvedValue({});
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(signInAnonymously).toHaveBeenCalled());
});

test('snapshot listener error surfaces a banner instead of a silently empty map', async () => {
  mockUseAuthState.mockReturnValue([{ uid: 'u1', isAnonymous: true }, false, undefined]);
  const errorCallbacks: Array<(err: Error) => void> = [];
  (onSnapshot as jest.Mock).mockImplementation(
    (_q: any, _next: any, onError: (err: Error) => void) => {
      errorCallbacks.push(onError);
      return () => {};
    }
  );

  render(
    <AuthGuard>
      <div>app content</div>
    </AuthGuard>
  );
  expect(screen.getByText('app content')).toBeTruthy();
  expect(errorCallbacks.length).toBe(2); // radii + groups

  act(() => {
    errorCallbacks[0](new Error('permission-denied'));
  });

  expect(screen.getByRole('alert').textContent).toContain("Couldn't load your saved locations");
  expect(screen.getByRole('alert').textContent).toContain('still saved');
  // App stays up behind the banner.
  expect(screen.getByText('app content')).toBeTruthy();
});
