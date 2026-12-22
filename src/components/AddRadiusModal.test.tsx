import React from 'react';
import { render, screen } from '@testing-library/react';
import AddRadiusModal from './AddRadiusModal';

test('hybrid Add modal is height-capped and its form scrolls', () => {
  const { container } = render(
    <AddRadiusModal
      isOpen
      onClose={() => {}}
      onConfirm={() => {}}
      groups={[]}
      onCreateGroup={async () => 'g1'}
      locatingMode="hybrid"
    />
  );
  // On a short/zoomed window the modal must cap its height and scroll
  // internally instead of clipping the bottom actions off-screen.
  const panel = container.querySelector('.max-h-\\[90dvh\\]');
  expect(panel).not.toBeNull();
  expect(panel!.className).toContain('flex');
  expect(panel!.className).toContain('flex-col');
  const form = panel!.querySelector('form');
  expect(form).not.toBeNull();
  expect(form!.className).toContain('overflow-y-auto');
  expect(form!.className).toContain('min-h-0');
  // Header (with close) sits outside the scroller; actions inside it.
  expect(screen.getByText('Add Location', { selector: 'h3' })).not.toBeNull();
  expect(form!.contains(screen.getByRole('button', { name: 'Cancel' }))).toBe(true);
  expect(
    form!.contains(screen.getByRole('button', { name: 'Add Location' }))
  ).toBe(true);
});
