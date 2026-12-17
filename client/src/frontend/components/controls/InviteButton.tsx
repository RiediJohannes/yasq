import { Permissions, PermissionUtils } from '@discord/embedded-app-sdk';
import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';

import { discordSdk } from '@globals';

import { WithTooltip } from '@components/layout/Tooltip';

export function InviteButton(): JSX.Element {
  const [canInvite, setCanInvite] = useState(false);

  useEffect(() => {
    async function checkPermissions(): Promise<void> {
      try {
        const { permissions } = await discordSdk.commands.getChannelPermissions();
        if (PermissionUtils.can(Permissions.CREATE_INSTANT_INVITE, permissions)) {
          setCanInvite(true);
        }
      } catch (error) {
        console.warn('Could not fetch channel permissions:', error);
        setCanInvite(false);
      }
    }

    void checkPermissions();
  }, []);

  const buttonElement = (
    <button
      type="button"
      disabled={!canInvite}
      onClick={async () => {
        try {
          await discordSdk.commands.openInviteDialog();
        } catch (error) {
          console.error('Failed to open invite dialog:', error);
        }
      }}
    >
      Invite more players
    </button>
  );

  if (!canInvite) {
    return (
      <WithTooltip text="You do not have permission to create invites in this channel.">{buttonElement}</WithTooltip>
    );
  }

  return buttonElement;
}
