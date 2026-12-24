const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const sandbox = { window: {}, Blob };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/track-model.js'), 'utf8'), sandbox);
const model = sandbox.window.PikapTrackModel;

test('records contain the complete schema and JSON never includes a file handle or playback URL', () => {
  const handle = { name: 'song.wav' };
  const track = model.normalize({ id: 7, fileKey: 'song.wav::44', name: 'Legacy title', handle, url: 'blob:temporary', rating: 0 });
  assert.deepEqual(Object.keys(track), Array.from(model.fields));
  assert.equal(track.title, 'Legacy title');
  assert.equal(track.handle, handle);
  assert.equal(track.rating, 0);
  assert.equal(model.serialize(track).handle, null);
  assert.equal('url' in track, false);
  assert.equal(track.lastPlayed, null);
  assert.equal(track.bitrate, null);
  assert.equal(track.favorite, false);
});

test('legacy metadata and listening history migrate together', () => {
  const records = model.migrate({ song: { title: 'Edited', artist: 'Artist', album: 'Album' } }, [
    { fileKey: 'song', name: 'Old', ts: 1000, seconds: 12.5 },
    { fileKey: 'song', name: 'Old', ts: 2000, seconds: 17.5 },
    { fileKey: 'other', title: 'Other', ts: 1500, seconds: 3 }
  ]);
  assert.equal(records.song.title, 'Edited');
  assert.equal(records.song.totalListeningSeconds, 30);
  assert.equal(records.song.playCount, 2);
  assert.equal(records.song.lastPlayed, 2000);
  assert.notEqual(records.song.id, records.other.id);
});

test('invalid counters and ratings normalize safely', () => {
  const track = model.normalize({ playCount: Infinity, skipCount: -3, totalListeningSeconds: Infinity, rating: 12 });
  assert.equal(track.playCount, 0);
  assert.equal(track.skipCount, 0);
  assert.equal(track.totalListeningSeconds, 0);
  assert.equal(track.rating, 5);
});
