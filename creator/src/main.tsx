import type { JSX } from 'preact';
import { render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';

import type { Playlist, Track } from '@yasq/shared';

import defaultCover from '../../client/src/assets/default.svg';
import { FilterSidebar } from './components/FilterSidebar';
import { PermissionsForm } from './components/PermissionsForm';
import { PermissionsList } from './components/PermissionsList';
import type { DiscordUser, PermissionRule } from './types';
import { matchesSearch } from './utils/search';

import './style.css';

import { PlaylistForm } from './components/PlaylistForm';
import { PlaylistList } from './components/PlaylistList';
import { SettingsForm } from './components/SettingsForm';
import { TrackForm } from './components/TrackForm';
import { TrackList } from './components/TrackList';

type Route =
  | { type: 'tracks-list'; page: number }
  | { type: 'tracks-new' }
  | { type: 'tracks-edit'; index: number }
  | { type: 'playlists-list'; page: number }
  | { type: 'playlists-new' }
  | { type: 'playlists-edit'; index: number }
  | { type: 'settings' }
  | { type: 'permissions-list'; page: number }
  | { type: 'permissions-new' }
  | { type: 'permissions-edit'; index: number };

type SelectedTagsState = Record<string, string[]>;

const formatPlayerTime = (time: number): string => {
  if (!Number.isFinite(time)) return '0:00';
  const minutes = Math.floor(time / 60);
  const seconds = Math.floor(time % 60);
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
};

/** Parses a URL path segment as a list index. Returns `null` for anything but a plain non-negative integer. */
const parseIndex = (segment: string): number | null => {
  const index = Number(segment);
  return /^\d+$/.test(segment) && Number.isSafeInteger(index) ? index : null;
};

export function App(): JSX.Element {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [permissions, setPermissions] = useState<PermissionRule[]>([]);
  const [permissionsError, setPermissionsError] = useState('');
  const [permissionUserProfiles, setPermissionUserProfiles] = useState<Record<string, DiscordUser>>({});
  const [permissionProfilesError, setPermissionProfilesError] = useState('');
  const [settings, setSettings] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTags, setSelectedTags] = useState<SelectedTagsState>({});
  const [selectedPermissionTypes, setSelectedPermissionTypes] = useState<PermissionRule['type'][]>([]);

  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackQueue, setPlaybackQueue] = useState<Track[]>([]);
  const [queuePosition, setQueuePosition] = useState(0);
  const [activePlaylistIndex, setActivePlaylistIndex] = useState<number | null>(null);
  const [autoPlayNext, setAutoPlayNext] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [showVolumeControl, setShowVolumeControl] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const volumeToggleRef = useRef<HTMLButtonElement>(null);
  const lastAudibleVolume = useRef(1);
  const playRequestId = useRef(0);
  const playbackGeneration = useRef(0);

  const playAudio = (): void => {
    const audio = audioRef.current;
    if (!audio) return;

    const requestId = ++playRequestId.current;
    const trackAudio = activeTrack?.audio;
    void audio.play().catch(error => {
      if (requestId !== playRequestId.current || audioRef.current !== audio) return;

      console.error('Failed to play audio:', trackAudio, error);
      setIsPlaying(false);
    });
  };

  const pauseAudio = (): void => {
    playRequestId.current++;
    playbackGeneration.current++;
    audioRef.current?.pause();
  };

  useEffect(() => {
    if (!activeTrack || !audioRef.current) return;

    const audio = audioRef.current;
    audio.volume = volume;
    audio.currentTime = 0;
    setCurrentTime(0);
    setDuration(0);
    playAudio();
  }, [activeTrack]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  const [pageSize, setPageSize] = useState<number>(10);

  // Parse current route from window.location path and search
  const parseRoute = (): Route => {
    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    const parts = path.split('/').filter(Boolean);

    const p = parseInt(params.get('page') || '1', 10);
    const page = Number.isFinite(p) ? Math.max(p, 1) : 1;

    if (parts[0] === 'settings') {
      return { type: 'settings' };
    }

    if (parts[0] === 'permissions') {
      if (parts[1] === 'new') return { type: 'permissions-new' };
      if (parts.length === 3 && parts[2] === 'edit') {
        const index = parseIndex(parts[1]);
        if (index !== null) return { type: 'permissions-edit', index };
      }
      return { type: 'permissions-list', page };
    }

    if (parts[0] === 'playlists') {
      if (parts[1] === 'new') return { type: 'playlists-new' };
      if (parts.length === 3 && parts[2] === 'edit') {
        const index = parseIndex(parts[1]);
        if (index !== null) return { type: 'playlists-edit', index };
      }
      return { type: 'playlists-list', page };
    }

    // Default or /tracks routes
    if (parts[1] === 'new') return { type: 'tracks-new' };
    if (parts.length === 3 && parts[2] === 'edit') {
      const index = parseIndex(parts[1]);
      if (index !== null) return { type: 'tracks-edit', index };
    }

    return { type: 'tracks-list', page };
  };

  const [route, setRoute] = useState<Route>(parseRoute);

  const availableTagsByCategory = useMemo(() => {
    const groups: Record<string, string[]> = {};
    tracks.forEach(track => {
      track.tags?.forEach(tag => {
        if (!groups[tag.type]) groups[tag.type] = [];
        if (!groups[tag.type].includes(tag.value)) {
          groups[tag.type].push(tag.value);
        }
      });
    });

    // Sort tag values within each category alphabetically
    Object.keys(groups).forEach(type => groups[type].sort());
    return groups;
  }, [tracks]);

  const indexedTracks = tracks.map((track, originalIndex) => ({ track, originalIndex }));

  const baseTracks = useMemo(() => {
    return indexedTracks.filter(({ track }) => {
      return matchesSearch(searchQuery, track.title, track.game);
    });
  }, [tracks, searchQuery]);

  const activeTagCategories = Object.entries(selectedTags).filter(([_, vals]): boolean => vals.length > 0);

  const filteredTracks = useMemo(() => {
    if (activeTagCategories.length === 0) return baseTracks;

    return baseTracks.filter(({ track }) =>
      activeTagCategories.every(([type, selectedVals]) =>
        track.tags?.some(t => t.type === type && selectedVals.includes(t.value))
      )
    );
  }, [baseTracks, activeTagCategories]);

  const indexedPlaylists = playlists.map((playlist, originalIndex) => ({ playlist, originalIndex }));
  const filteredPlaylists = indexedPlaylists.filter(({ playlist }) => matchesSearch(searchQuery, playlist.name));
  const trackDetailsByAudio = new Map(tracks.map(track => [track.audio, track]));
  const filteredPermissions = permissions
    .map((rule, originalIndex) => ({ rule, originalIndex }))
    .filter(({ rule }) => {
      const matchesType = selectedPermissionTypes.length === 0 || selectedPermissionTypes.includes(rule.type);
      const searchableValues = [
        rule.type,
        ...rule.userIds.flatMap(userId => [userId, permissionUserProfiles[userId]?.username ?? '']),
        ...rule.files.flatMap(file => {
          const track = trackDetailsByAudio.get(file);
          return [file, track?.game ?? '', track?.title ?? ''];
        }),
      ];
      return matchesType && matchesSearch(searchQuery, ...searchableValues);
    });

  const tracksTotalPages = Math.ceil(filteredTracks.length / pageSize) || 1;
  const playlistTotalPages = Math.ceil(filteredPlaylists.length / pageSize) || 1;
  const permissionsTotalPages = Math.ceil(filteredPermissions.length / pageSize) || 1;

  // Sync route on browser back/forward buttons
  useEffect(() => {
    const handlePopState = (): void => setRoute(parseRoute());
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Clamp pages if needed after data loads
  useEffect(() => {
    if (route.type === 'tracks-list' && tracks.length > 0 && route.page > tracksTotalPages) {
      navigate(`/tracks?page=${tracksTotalPages}`);
    }
    if (route.type === 'playlists-list' && playlists.length > 0 && route.page > playlistTotalPages) {
      navigate(`/playlists?page=${playlistTotalPages}`);
    }
    if (route.type === 'permissions-list' && filteredPermissions.length > 0 && route.page > permissionsTotalPages) {
      navigate(`/permissions?page=${permissionsTotalPages}`);
    }
  }, [
    tracks.length,
    tracksTotalPages,
    playlists.length,
    playlistTotalPages,
    permissions.length,
    filteredPermissions.length,
    permissionsTotalPages,
    route,
  ]);

  // Navigation helper
  const navigate = (url: string, returnPage?: number): void => {
    const currentState = window.history.state || {};
    const newState = returnPage !== undefined ? { ...currentState, returnPage } : currentState;
    window.history.pushState(newState, '', url);
    setRoute(parseRoute());
  };

  const handleTrackFormSuccess = async (): Promise<void> => {
    await fetchTracks();

    let targetPage: number;
    if (route.type === 'tracks-edit') {
      targetPage = Math.floor(route.index / pageSize) + 1;
    } else {
      targetPage = Math.ceil((tracks.length + 1) / pageSize);
    }

    navigate(`/tracks?page=${targetPage}`);
  };

  const handlePlaylistFormSuccess = async (): Promise<void> => {
    await fetchPlaylists();

    let targetPage: number;
    if (route.type === 'playlists-edit') {
      targetPage = Math.floor(route.index / pageSize) + 1;
    } else {
      targetPage = Math.ceil((playlists.length + 1) / pageSize);
    }

    navigate(`/playlists?page=${targetPage}`);
  };

  const handlePermissionFormSuccess = async (): Promise<void> => {
    await fetchPermissions();

    let targetPage: number;
    if (route.type === 'permissions-edit') {
      targetPage = Math.floor(route.index / pageSize) + 1;
    } else {
      targetPage = Math.ceil((permissions.length + 1) / pageSize);
    }

    navigate(`/permissions?page=${targetPage}`);
  };

  const fetchTracks = async (): Promise<void> => {
    const res = await fetch('/api/tracks');
    if (res.ok) setTracks(await res.json());
  };

  const fetchPlaylists = async (): Promise<void> => {
    const res = await fetch('/api/playlists');
    if (res.ok) setPlaylists(await res.json());
  };

  const fetchSettings = async (): Promise<void> => {
    const res = await fetch('/api/settings');
    if (res.ok) setSettings(await res.json());
  };

  const fetchPermissions = async (): Promise<void> => {
    const res = await fetch('/api/permissions');
    if (res.ok) setPermissions(await res.json());
  };

  useEffect(() => {
    let isCurrent = true;
    const userIds = [...new Set(permissions.flatMap(rule => rule.userIds))];
    if (userIds.length === 0) {
      setPermissionUserProfiles({});
      setPermissionProfilesError('');
      return () => {
        isCurrent = false;
      };
    }

    const loadProfiles = async (): Promise<void> => {
      try {
        const users: DiscordUser[] = [];
        for (let offset = 0; offset < userIds.length; offset += 100) {
          const params = new URLSearchParams();
          userIds.slice(offset, offset + 100).forEach(id => params.append('id', id));
          const response = await fetch(`/api/discord-user-profiles?${params}`);
          const result = await response.json();
          if (!response.ok) {
            throw new Error(result.error || `Request failed (${response.status}).`);
          }
          users.push(...(result as DiscordUser[]));
        }

        if (isCurrent) {
          setPermissionUserProfiles(Object.fromEntries(users.map(user => [user.id, user])));
          setPermissionProfilesError('');
        }
      } catch (error) {
        if (isCurrent) {
          setPermissionProfilesError(error instanceof Error ? error.message : 'Could not load Discord user profiles.');
        }
      }
    };

    void loadProfiles();
    return () => {
      isCurrent = false;
    };
  }, [permissions]);

  useEffect(() => {
    void fetchTracks();
    void fetchPlaylists();
    void fetchSettings();
    void fetchPermissions().catch(error => {
      setPermissionsError(error instanceof Error ? error.message : 'Failed to load permissions.');
    });
  }, []);

  const closePlayer = (): void => {
    pauseAudio();
    setActiveTrack(null);
    setIsPlaying(false);
    setPlaybackQueue([]);
    setQueuePosition(0);
    setActivePlaylistIndex(null);
    setShowVolumeControl(false);
  };

  const deleteTrack = async (absoluteIndex: number): Promise<void> => {
    if (!confirm('Are you sure you want to delete this track?')) return;
    const res = await fetch(`/api/tracks/${absoluteIndex}`, { method: 'DELETE' });
    if (res.ok || res.status === 204) {
      if (activeTrack?.audio === tracks[absoluteIndex]?.audio) {
        closePlayer();
      }
      void fetchTracks();
    }
  };

  const deletePlaylist = async (absoluteIndex: number): Promise<void> => {
    if (!confirm('Are you sure you want to delete this playlist?')) return;
    const res = await fetch(`/api/playlists/${absoluteIndex}`, { method: 'DELETE' });
    if (res.ok || res.status === 204) {
      if (activePlaylistIndex === absoluteIndex) {
        playbackGeneration.current++;
        const trackIndex = tracks.findIndex(track => track.audio === activeTrack?.audio);
        setPlaybackQueue(tracks);
        setQueuePosition(Math.max(trackIndex, 0));
        setActivePlaylistIndex(null);
      } else if (activePlaylistIndex !== null && activePlaylistIndex > absoluteIndex) {
        setActivePlaylistIndex(index => (index === null ? null : index - 1));
      }
      void fetchPlaylists();
    }
  };

  const deletePermission = async (absoluteIndex: number): Promise<void> => {
    if (!confirm('Are you sure you want to delete this permission rule?')) return;
    const res = await fetch(`/api/permissions/${absoluteIndex}`, { method: 'DELETE' });
    if (res.ok || res.status === 204) void fetchPermissions();
  };

  const currentTracksPage = route.type === 'tracks-list' ? route.page : 1;
  const currentPlaylistPage = route.type === 'playlists-list' ? route.page : 1;
  const currentPermissionsPage = route.type === 'permissions-list' ? route.page : 1;

  const getPageNumbers = (current: number, total: number): (string | number)[] => {
    const delta = 2;
    const range: number[] = [];
    const rangeWithDots: (number | string)[] = [];
    let l: number | undefined;

    for (let i = 1; i <= total; i++) {
      if (i === 1 || i === total || (i >= current - delta && i <= current + delta)) {
        range.push(i);
      }
    }

    range.forEach(i => {
      if (l) {
        if (i - l === 2) {
          rangeWithDots.push(l + 1);
        } else if (i - l !== 1) {
          rangeWithDots.push('...');
        }
      }
      rangeWithDots.push(i);
      l = i;
    });

    return rangeWithDots;
  };

  const handlePageSizeChange = (newSize: number): void => {
    setPageSize(newSize);
    const currentTab = isTracksActive ? '/tracks' : isPlaylistsActive ? '/playlists' : '/permissions';
    navigate(`${currentTab}?page=1`);
  };

  const isTracksActive = route.type.startsWith('tracks');
  const isPlaylistsActive = route.type.startsWith('playlists');
  const isPermissionsActive = route.type.startsWith('permissions');
  const isSettingsActive = route.type === 'settings';

  const handlePlayTrack = (track: Track): void => {
    if (activeTrack?.audio === track.audio) {
      if (isPlaying) {
        pauseAudio();
      } else {
        playAudio();
      }
    } else {
      playbackGeneration.current++;
      const selectedTrackIndex = tracks.findIndex(candidate => candidate.audio === track.audio);
      setPlaybackQueue(selectedTrackIndex === -1 ? [track] : tracks);
      setQueuePosition(Math.max(selectedTrackIndex, 0));
      setActivePlaylistIndex(null);
      setActiveTrack(track);
    }
  };

  const handlePlayPlaylist = (playlist: Playlist, absoluteIndex: number): void => {
    if (activePlaylistIndex === absoluteIndex && activeTrack) {
      if (isPlaying) {
        pauseAudio();
      } else if (audioRef.current?.ended && playbackQueue[0]) {
        playQueueTrack(0);
      } else {
        playAudio();
      }
      return;
    }

    const queue = playlist.tracks
      .map(audioFilename => tracks.find(track => track.audio === audioFilename))
      .filter((track): track is Track => track !== undefined);
    if (queue.length === 0) return;

    playbackGeneration.current++;
    setPlaybackQueue(queue);
    setQueuePosition(0);
    setActivePlaylistIndex(absoluteIndex);
    setActiveTrack(queue[0]);
  };

  const playQueueTrack = (position: number): void => {
    const track = playbackQueue[position];
    if (!track) return;
    playbackGeneration.current++;
    setQueuePosition(position);
    setActiveTrack(track);
  };

  const activePlaybackGeneration = playbackGeneration.current;

  return (
    <div className="creator-wrapper">
      <header className="creator-header">
        <h2>YASQ Creator Dashboard</h2>
        <nav className="main-tabs">
          <button
            type="button"
            className={`secondary-btn ${isTracksActive ? 'active' : ''}`}
            onClick={() => navigate('/tracks')}
          >
            Tracks
          </button>

          <button
            type="button"
            className={`secondary-btn ${isPlaylistsActive ? 'active' : ''}`}
            onClick={() => navigate('/playlists')}
          >
            Playlists
          </button>

          <button
            type="button"
            className={`secondary-btn ${isPermissionsActive ? 'active' : ''}`}
            onClick={() => navigate('/permissions')}
          >
            Permissions
          </button>

          <button
            type="button"
            className={`secondary-btn ${isSettingsActive ? 'active' : ''}`}
            onClick={() => navigate('/settings')}
          >
            Settings
          </button>
        </nav>
      </header>

      <div className="creator-body">
        {(route.type === 'tracks-list' || route.type === 'playlists-list' || route.type === 'permissions-list') && (
          <aside className="card creator-sidebar">
            <FilterSidebar
              selectedTags={selectedTags}
              setSelectedTags={setSelectedTags}
              activeTagCategories={activeTagCategories}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              availableTagsByCategory={availableTagsByCategory}
              baseTracks={baseTracks}
              isTracksActive={isTracksActive}
              isPermissionsActive={isPermissionsActive}
              selectedPermissionTypes={selectedPermissionTypes}
              setSelectedPermissionTypes={setSelectedPermissionTypes}
            />
          </aside>
        )}

        <main className="creator-main-content">
          {route.type === 'tracks-list' && (
            <TrackList
              tracks={filteredTracks}
              currentPage={currentTracksPage}
              totalPages={tracksTotalPages}
              pageSize={pageSize}
              onPageSizeChange={handlePageSizeChange}
              onNavigate={navigate}
              onDelete={deleteTrack}
              onPlayTrack={handlePlayTrack}
              activeTrack={activeTrack}
              isPlaying={isPlaying}
              hasActiveFilters={Boolean(searchQuery) || activeTagCategories.length > 0}
              getPageNumbers={getPageNumbers}
            />
          )}

          {(route.type === 'tracks-new' || route.type === 'tracks-edit') && (
            <TrackForm
              isEditing={route.type === 'tracks-edit'}
              indexedTrack={
                route.type === 'tracks-edit' && tracks[route.index]
                  ? { track: tracks[route.index], originalIndex: route.index }
                  : undefined
              }
              tracks={tracks}
              availableTagsByCategory={availableTagsByCategory}
              onSuccess={handleTrackFormSuccess}
              onCancel={() => {
                const returnPage = window.history.state?.returnPage || 1;
                navigate(`/tracks?page=${returnPage}`);
              }}
            />
          )}

          {route.type === 'playlists-list' && (
            <PlaylistList
              playlists={filteredPlaylists}
              tracks={tracks}
              currentPage={currentPlaylistPage}
              totalPages={playlistTotalPages}
              pageSize={pageSize}
              onPageSizeChange={handlePageSizeChange}
              onNavigate={navigate}
              onDelete={deletePlaylist}
              onPlayTrack={handlePlayTrack}
              onPlayPlaylist={handlePlayPlaylist}
              activeTrack={activeTrack}
              activePlaylistIndex={activePlaylistIndex}
              isPlaying={isPlaying}
              hasActiveFilters={Boolean(searchQuery) || activeTagCategories.length > 0}
              getPageNumbers={getPageNumbers}
            />
          )}

          {(route.type === 'playlists-new' || route.type === 'playlists-edit') && (
            <PlaylistForm
              isEditing={route.type === 'playlists-edit'}
              indexedPlaylist={
                route.type === 'playlists-edit' && playlists[route.index]
                  ? { playlist: playlists[route.index], originalIndex: route.index }
                  : undefined
              }
              tracks={tracks}
              onSuccess={handlePlaylistFormSuccess}
              onCancel={() => {
                const returnPage = window.history.state?.returnPage || 1;
                navigate(`/playlists?page=${returnPage}`);
              }}
            />
          )}

          {route.type === 'settings' &&
            (settings ? <SettingsForm initialSettings={settings} /> : <p>Loading settings...</p>)}

          {route.type === 'permissions-list' && (
            <>
              {permissionsError && <p role="alert">{permissionsError}</p>}
              {permissionProfilesError && <p role="alert">{permissionProfilesError}</p>}
              <PermissionsList
                permissions={filteredPermissions}
                tracks={tracks}
                userProfiles={permissionUserProfiles}
                currentPage={currentPermissionsPage}
                totalPages={permissionsTotalPages}
                pageSize={pageSize}
                onPageSizeChange={handlePageSizeChange}
                onNavigate={navigate}
                onDelete={index => void deletePermission(index)}
                onPlayTrack={handlePlayTrack}
                activeTrack={activeTrack}
                isPlaying={isPlaying}
                getPageNumbers={getPageNumbers}
                hasActiveFilters={Boolean(searchQuery) || selectedPermissionTypes.length > 0}
              />
            </>
          )}

          {(route.type === 'permissions-new' || route.type === 'permissions-edit') && (
            <PermissionsForm
              isEditing={route.type === 'permissions-edit'}
              indexedRule={
                route.type === 'permissions-edit' && permissions[route.index]
                  ? { rule: permissions[route.index], originalIndex: route.index }
                  : undefined
              }
              tracks={tracks}
              onSuccess={handlePermissionFormSuccess}
              onCancel={() => {
                const returnPage = window.history.state?.returnPage || 1;
                navigate(`/permissions?page=${returnPage}`);
              }}
            />
          )}
        </main>

        {activeTrack && (
          <aside className="card central-audio-player">
            <button
              type="button"
              className="secondary-btn player-small-btn player-close-btn"
              onClick={closePlayer}
              aria-label="Close player"
            >
              &times;
            </button>
            <div className="player-meta">
              <img
                loading="lazy"
                src={activeTrack.cover ? `/covers/${activeTrack.cover}` : defaultCover}
                alt={`Cover of ${activeTrack.game}`}
                onError={e => {
                  (e.currentTarget as HTMLImageElement).src = defaultCover;
                }}
              />
              <div className="track-info">
                <p>
                  <strong>{activeTrack.game}</strong>
                </p>
                <p>
                  <i>{activeTrack.title}</i>
                </p>
              </div>
            </div>
            <audio
              key={activeTrack.audio}
              ref={audioRef}
              src={`/music/${activeTrack.audio}`}
              className="player-audio-engine"
              aria-hidden="true"
              tabIndex={-1}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onTimeUpdate={e => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={e => setDuration(e.currentTarget.duration)}
              onError={e => {
                console.error(`Unable to load audio file "${activeTrack.audio}":`, e.currentTarget.error);
                setIsPlaying(false);
              }}
              onEnded={e => {
                const audio = e.currentTarget;
                if (
                  audioRef.current !== audio ||
                  !audio.ended ||
                  activePlaybackGeneration !== playbackGeneration.current
                ) {
                  return;
                }

                if (autoPlayNext && queuePosition < playbackQueue.length - 1) {
                  playQueueTrack(queuePosition + 1);
                } else {
                  setIsPlaying(false);
                }
              }}
            />
            {activePlaylistIndex !== null && (
              <p className="player-playlist-meta">
                <strong>{playlists[activePlaylistIndex]?.name ?? 'Playlist'}</strong>
                <span>
                  ({queuePosition + 1}/{playbackQueue.length})
                </span>
              </p>
            )}
            <div className="player-controls">
              <div className="player-transport-controls">
                <button
                  type="button"
                  className={`secondary-btn player-small-btn ${autoPlayNext ? 'active' : ''}`}
                  aria-label={autoPlayNext ? 'Autoplay enabled' : 'Autoplay disabled'}
                  aria-pressed={autoPlayNext}
                  title="Autoplay"
                  onClick={() => setAutoPlayNext(current => !current)}
                >
                  ⇄
                </button>
                <div className="player-track-transport">
                  {playbackQueue.length > 1 && (
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => playQueueTrack((queuePosition - 1 + playbackQueue.length) % playbackQueue.length)}
                      aria-label="Previous track"
                    >
                      ⏮
                    </button>
                  )}
                  <button
                    type="button"
                    className="primary-btn player-play-btn"
                    onClick={() => {
                      if (isPlaying) {
                        pauseAudio();
                      } else {
                        playAudio();
                      }
                    }}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                  >
                    {isPlaying ? '⏸' : '▶'}
                  </button>
                  {playbackQueue.length > 1 && (
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => playQueueTrack((queuePosition + 1) % playbackQueue.length)}
                      aria-label="Next track"
                    >
                      ⏭
                    </button>
                  )}
                </div>
                <div className="player-volume-section">
                  <button
                    type="button"
                    className="secondary-btn player-small-btn"
                    ref={volumeToggleRef}
                    aria-label="Volume settings"
                    aria-expanded={showVolumeControl}
                    aria-controls="player-volume-popover"
                    onClick={() => setShowVolumeControl(current => !current)}
                  >
                    {volume === 0 ? '🔇' : volume < 0.5 ? '🔉' : '🔊'}
                  </button>
                  {showVolumeControl && (
                    <fieldset
                      id="field player-volume-popover"
                      className="player-volume-popover"
                      role="group"
                      aria-label="Volume controls"
                      onKeyDown={e => {
                        if (e.key === 'Escape') {
                          setShowVolumeControl(false);
                          volumeToggleRef.current?.focus();
                        }
                      }}
                    >
                      <button
                        type="button"
                        className="secondary-btn player-mute-btn"
                        aria-label={volume === 0 ? 'Unmute' : 'Mute'}
                        aria-pressed={volume === 0}
                        onClick={() => {
                          const nextVolume = volume === 0 ? lastAudibleVolume.current : 0;
                          if (volume > 0) lastAudibleVolume.current = volume;
                          setVolume(nextVolume);
                          if (audioRef.current) audioRef.current.volume = nextVolume;
                        }}
                      >
                        {volume === 0 ? '🔇' : '🔊'}
                      </button>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.01"
                        value={volume}
                        aria-label="Volume"
                        onInput={e => {
                          const nextVolume = Number((e.currentTarget as HTMLInputElement).value);
                          setVolume(nextVolume);
                          if (nextVolume > 0) lastAudibleVolume.current = nextVolume;
                          if (audioRef.current) audioRef.current.volume = nextVolume;
                        }}
                      />
                      <span className="player-volume-value">{Math.round(volume * 100)}%</span>
                    </fieldset>
                  )}
                </div>
              </div>
              <div className="player-seek-controls">
                <span>{formatPlayerTime(currentTime)}</span>
                <input
                  type="range"
                  min="0"
                  max={duration || 0}
                  step="0.1"
                  value={Math.min(currentTime, duration || 0)}
                  aria-label="Seek"
                  disabled={!duration}
                  onInput={e => {
                    const time = Number((e.currentTarget as HTMLInputElement).value);
                    setCurrentTime(time);
                    if (audioRef.current) audioRef.current.currentTime = time;
                  }}
                />
                <span>{formatPlayerTime(duration)}</span>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('Boot failed: No element with id "app" found in index.html');
}
render(<App />, appRoot);
