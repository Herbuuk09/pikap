(() => {
  'use strict';
  const fields = Object.freeze([
    'id', 'fileKey', 'title', 'artist', 'album', 'albumArtist', 'year', 'genre',
    'trackNumber', 'discNumber', 'duration', 'filePath', 'handle', 'format',
    'bitrate', 'sampleRate', 'dateAdded', 'lastPlayed', 'playCount', 'skipCount',
    'totalListeningSeconds', 'favorite', 'rating', 'kind'
  ]);
  const text = value => typeof value === 'string' ? value : '';
  const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  const count = value => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
  function normalize(data = {}) {
    return {
      id: positive(data.id),
      fileKey: text(data.fileKey),
      title: text(data.title || data.name),
      artist: text(data.artist),
      album: text(data.album),
      albumArtist: text(data.albumArtist),
      year: positive(data.year),
      genre: text(data.genre),
      trackNumber: positive(data.trackNumber),
      discNumber: positive(data.discNumber),
      duration: positive(data.duration),
      filePath: text(data.filePath) || null,
      handle: data.handle || null,
      format: text(data.format),
      bitrate: positive(data.bitrate),
      sampleRate: positive(data.sampleRate),
      dateAdded: positive(data.dateAdded) || Date.now(),
      lastPlayed: positive(data.lastPlayed),
      playCount: count(data.playCount),
      skipCount: count(data.skipCount),
      totalListeningSeconds: Number.isFinite(Number(data.totalListeningSeconds)) ? Math.max(0, Number(data.totalListeningSeconds)) : 0,
      favorite: data.favorite === true,
      rating: typeof data.rating === 'number' && Number.isFinite(data.rating) ? Math.min(5, Math.max(0, Math.round(data.rating))) : null,
      kind: ['music', 'podcast', 'book'].includes(data.kind) ? data.kind : 'song'
    };
  }
  function serialize(track) {
    const result = normalize(track);
    // FileSystemFileHandle is stored by IndexedDB's structured clone, never JSON.
    result.handle = null;
    return result;
  }
  function migrate(legacy, log) {
    const records = Object.create(null);
    let id = 1;
    for (const [fileKey, data] of Object.entries(legacy || {})) {
      records[fileKey] = normalize({ ...data, id: id++, fileKey });
    }
    for (const entry of log) {
      const fileKey = entry.fileKey;
      if (!fileKey) continue;
      const track = records[fileKey] ||= normalize({ id: id++, fileKey, title: entry.title || entry.name, artist: entry.artist, album: entry.album, dateAdded: entry.ts });
      track.playCount++;
      track.totalListeningSeconds += entry.seconds;
      track.lastPlayed = Math.max(track.lastPlayed || 0, entry.ts);
      track.dateAdded = Math.min(track.dateAdded, entry.ts);
    }
    return records;
  }
  window.PikapTrackModel = Object.freeze({ fields, normalize, serialize, migrate });
})();
