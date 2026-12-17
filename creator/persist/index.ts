import type { Plugin } from 'vite';

import { registerDiscordMiddleware } from './discord.middleware';
import { registerPermissionsMiddleware } from './permissions.middleware';
import { registerPlaylistsMiddleware } from './playlists.middleware';
import { registerSettingsMiddleware } from './settings.middleware';
import { registerStaticMiddlewares } from './static.middleware';
import { registerTracksMiddleware } from './tracks.middleware';
import { registerUploadMiddleware } from './upload.middleware';

export function persistPlugin(): Plugin {
  return {
    name: 'persist',
    configureServer(server): void {
      registerStaticMiddlewares(server);
      registerUploadMiddleware(server);
      registerTracksMiddleware(server);
      registerPlaylistsMiddleware(server);
      registerSettingsMiddleware(server);
      registerPermissionsMiddleware(server);
      registerDiscordMiddleware(server);
    },
  };
}
