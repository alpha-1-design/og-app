import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeInput, cleanup, click, findButton, render } from '../../test/reactHarness';
import type { LocalProfile } from '../../types/Profile';
import { ProfileDialog } from './ProfileDialog';

afterEach(cleanup);

const profile: LocalProfile = {
  id: 'local-profile',
  displayName: '',
  avatarId: 'aurora',
};

describe('ProfileDialog', () => {
  it('saves a display name and selected built-in avatar', async () => {
    const onSave = vi.fn(async () => {});
    const onClose = vi.fn();
    const root = render(
      <ProfileDialog
        profile={profile}
        saving={false}
        error={null}
        onSave={onSave}
        onLogout={vi.fn()}
        onOpenSettings={vi.fn()}
        onClose={onClose}
      />,
    );

    changeInput(document.querySelector<HTMLInputElement>('input'), 'Riley');
    click(findButton(root, 'Choose Moss avatar'));
    await act(async () => {
      click(findButton(root, 'Save profile'));
      await Promise.resolve();
    });

    expect(onSave).toHaveBeenCalledWith('Riley', 'moss');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('exposes Settings without leaving the dialog accidentally', () => {
    const onOpenSettings = vi.fn();
    const root = render(
      <ProfileDialog
        profile={profile}
        saving={false}
        error={null}
        onSave={vi.fn(async () => {})}
        onLogout={vi.fn()}
        onOpenSettings={onOpenSettings}
        onClose={vi.fn()}
      />,
    );

    click(findButton(root, 'Settings'));

    expect(onOpenSettings).toHaveBeenCalledOnce();
  });
});
