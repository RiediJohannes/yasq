import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';

import type { Playlist, Track } from '@yasq/shared';

import { matchesSearch } from '../utils/search';

interface PlaylistFormProps {
  isEditing: boolean;
  indexedPlaylist?: { playlist: Playlist; originalIndex: number };
  tracks: Track[];
  onSuccess: () => Promise<void> | void;
  onCancel: () => void;
}

export function PlaylistForm({
  isEditing,
  indexedPlaylist,
  tracks,
  onSuccess,
  onCancel,
}: PlaylistFormProps): JSX.Element {
  // Playlist Form State
  const [playlistName, setPlaylistName] = useState('');
  const [selectedTracks, setSelectedTracks] = useState<string[]>([]);
  const [trackSearch, setTrackSearch] = useState('');

  useEffect(() => {
    if (isEditing) {
      const playlist = indexedPlaylist?.playlist;
      if (playlist) {
        setPlaylistName(playlist.name);
        setSelectedTracks(playlist.tracks);
      }
    } else {
      setPlaylistName('');
      setSelectedTracks([]);
    }
    setTrackSearch('');
  }, [isEditing, indexedPlaylist]);

  const submitPlaylist = async (e: Event): Promise<void> => {
    e.preventDefault();
    const playlistData: Playlist = { name: playlistName, tracks: selectedTracks };
    const url = isEditing ? `/api/playlists/${indexedPlaylist?.originalIndex}` : '/api/playlists';
    const method = isEditing ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(playlistData),
    });

    if (res.ok) {
      await onSuccess();
    }
  };

  const toggleTrackInPlaylist = (audioFilename: string): void => {
    if (selectedTracks.includes(audioFilename)) {
      setSelectedTracks(selectedTracks.filter(f => f !== audioFilename));
    } else {
      setSelectedTracks([...selectedTracks, audioFilename]);
    }
  };

  const moveTrack = (index: number, offset: number): void => {
    const targetIndex = index + offset;
    if (targetIndex < 0 || targetIndex >= selectedTracks.length) return;

    const reorderedTracks = [...selectedTracks];
    [reorderedTracks[index], reorderedTracks[targetIndex]] = [reorderedTracks[targetIndex], reorderedTracks[index]];
    setSelectedTracks(reorderedTracks);
  };

  const matchingTracks = tracks.filter(track => matchesSearch(trackSearch, track.game, track.title, track.audio));

  return (
    <>
      <div className="tab-actions">
        <button
          type="button"
          onClick={onCancel}
          className="secondary-btn"
        >
          ← Back to Playlists
        </button>
      </div>

      <form
        onSubmit={submitPlaylist}
        className="card creator-form"
      >
        <h3>{isEditing ? 'Edit Playlist' : 'Add New Playlist'}</h3>

        <div className="field">
          <label htmlFor="playlist-name-input">Playlist Name</label>
          <input
            id="playlist-name-input"
            type="text"
            required
            value={playlistName}
            onInput={e => setPlaylistName((e.target as HTMLInputElement).value)}
          />
        </div>

        <fieldset className="field">
          <legend>Add Tracks ({selectedTracks.length} selected)</legend>
          <div className="search-input-wrapper">
            <input
              id="playlist-track-search"
              type="text"
              placeholder="Search tracks by game, title, or filename..."
              value={trackSearch}
              onInput={e => setTrackSearch((e.target as HTMLInputElement).value)}
            />
            {trackSearch && (
              <button
                type="button"
                onClick={() => setTrackSearch('')}
                className="secondary-btn clear-search-btn"
                aria-label="Clear track search"
              >
                &times;
              </button>
            )}
          </div>
          <div className="playlist-track-selector">
            {matchingTracks.length === 0 ? (
              <p className="empty-text">No tracks match your search.</p>
            ) : (
              matchingTracks.map(t => (
                <label
                  key={t.audio}
                  className="playlist-track-item"
                >
                  <input
                    type="checkbox"
                    checked={selectedTracks.includes(t.audio)}
                    onChange={() => toggleTrackInPlaylist(t.audio)}
                  />
                  <span>
                    <strong>{t.game}</strong> - {t.title} <small>({t.audio})</small>
                  </span>
                </label>
              ))
            )}
          </div>
        </fieldset>

        <fieldset className="field">
          <legend>Playlist order</legend>
          {selectedTracks.length === 0 ? (
            <p className="empty-text">Add tracks above to arrange the playlist.</p>
          ) : (
            <ol className="playlist-order-list">
              {selectedTracks.map((audioFilename, index) => {
                const track = tracks.find(candidate => candidate.audio === audioFilename);
                return (
                  <li
                    key={`${audioFilename}-${index}`}
                    className="playlist-order-item"
                  >
                    <span>{track ? `${track.game} - ${track.title}` : `${audioFilename} (Unknown track)`}</span>
                    <div className="playlist-order-actions">
                      <button
                        type="button"
                        className="secondary-btn"
                        aria-label={`Move ${track?.title ?? audioFilename} up`}
                        disabled={index === 0}
                        onClick={() => moveTrack(index, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="secondary-btn"
                        aria-label={`Move ${track?.title ?? audioFilename} down`}
                        disabled={index === selectedTracks.length - 1}
                        onClick={() => moveTrack(index, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="danger-btn"
                        onClick={() => toggleTrackInPlaylist(audioFilename)}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </fieldset>

        <div className="form-actions">
          <button
            type="submit"
            className="primary-btn"
          >
            {isEditing ? 'Update Playlist' : 'Save Playlist'}
          </button>
          <button
            type="button"
            className="secondary-btn"
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </form>
    </>
  );
}
