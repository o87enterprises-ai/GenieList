/* Unpublished tours live on this device only (IndexedDB). Photos are stored as blobs and referenced from a draft as
   "local:<id>"; they are uploaded when the tour is published.
   A record: { id, owner, title, draft, remoteId, published, dirty, syncedAt, uploaded: { ref: url }, updatedAt } */
window.GLLocal = (function () {
  var opening = null;
  function open() {
    return opening || (opening = new Promise(function (res, rej) {
      var r = indexedDB.open('genielist', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('tours', { keyPath: 'id' }); r.result.createObjectStore('photos'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { opening = null; rej(new Error('This browser will not let GenieList save on this device. Private windows often block it.')); };
    }));
  }
  function run(store, mode, work) {
    return open().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(store, mode), q = work(t.objectStore(store));
        t.oncomplete = function () { res(q.result); };
        t.onabort = t.onerror = function () { rej(new Error('Could not save on this device. It may be out of space.')); };
      });
    });
  }
  var get = function (id) { return run('tours', 'readonly', function (s) { return s.get(id); }); };
  var all = function (owner) { return run('tours', 'readonly', function (s) { return s.getAll(); }).then(function (rows) { return rows.filter(function (r) { return r.owner === owner; }); }); };
  var put = function (rec) { rec.updatedAt = Date.now(); return run('tours', 'readwrite', function (s) { return s.put(rec); }).then(function () { return rec; }); };
  var photo = function (ref) { return run('photos', 'readonly', function (s) { return s.get(ref); }); };
  function putPhoto(blob, name) {
    var ref = 'local:' + crypto.randomUUID();
    return run('photos', 'readwrite', function (s) { return s.put({ blob: blob, name: name }, ref); }).then(function () { return ref; });
  }
  // Removes a tour and its photos from this device.
  function remove(id) {
    return get(id).then(function (rec) {
      if (!rec) return;
      return Promise.all(refs(rec.draft).concat(Object.keys(rec.uploaded || {})).map(function (ref) {
        return run('photos', 'readwrite', function (s) { return s.delete(ref); });
      })).then(function () { return run('tours', 'readwrite', function (s) { return s.delete(id); }); });
    });
  }
  // Ask the browser not to clear this storage on its own. It may say no; the backup file covers that.
  var persist = function () { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); };

  // Copy of `value` with every string passed through fn.
  function map(value, fn) {
    if (typeof value === 'string') return fn(value);
    if (Array.isArray(value)) return value.map(function (v) { return map(v, fn); });
    if (value && typeof value === 'object') { var o = {}; Object.keys(value).forEach(function (k) { if (value[k] !== undefined) o[k] = map(value[k], fn); }); return o; }
    return value;
  }
  function refs(value) {
    var found = {};
    map(value, function (s) { if (s.indexOf('local:') === 0) found[s] = 1; return s; });
    return Object.keys(found);
  }

  /* ---------------- backup file: the draft and its photos, to keep safe or move to another device ---------------- */
  var toDataUrl = function (blob) { return new Promise(function (res, rej) { var f = new FileReader(); f.onload = function () { res(f.result); }; f.onerror = rej; f.readAsDataURL(blob); }); };
  function backup(rec) {
    var photos = {};
    return refs(rec.draft).reduce(function (p, ref) {
      return p.then(function () { return photo(ref); }).then(function (ph) {
        if (!ph) throw new Error('A photo is missing from this device, so the backup would be incomplete.');
        return toDataUrl(ph.blob).then(function (data) { photos[ref] = { name: ph.name, data: data }; });
      });
    }, Promise.resolve()).then(function () {
      return new Blob([JSON.stringify({ genielist: 1, remoteId: rec.remoteId || null, draft: rec.draft, photos: photos })], { type: 'application/json' });
    });
  }
  // Reads a backup file and stores its photos. Returns { remoteId, draft }; the caller saves the record.
  function restore(file) {
    var bad = function () { throw new Error('That file is not a GenieList backup.'); };
    return file.text().then(function (t) {
      var b; try { b = JSON.parse(t); } catch (e) { bad(); }
      if (!b || b.genielist !== 1 || !b.draft || !b.draft.listing || !b.draft.listing.property) bad();
      var fresh = {};
      return refs(b.draft).reduce(function (p, ref) {
        var ph = (b.photos || {})[ref];
        if (!ph || String(ph.data).indexOf('data:image/jpeg;') !== 0) bad();
        return p.then(function () { return fetch(ph.data); }).then(function (r) { return r.blob(); })
          .then(function (blob) { return putPhoto(blob, ph.name); }).then(function (n) { fresh[ref] = n; });
      }, Promise.resolve()).then(function () {
        return { remoteId: b.remoteId, draft: map(b.draft, function (s) { return fresh[s] || s; }) };
      });
    });
  }

  return { get: get, all: all, put: put, remove: remove,photo: photo, putPhoto: putPhoto, persist: persist, map: map, refs: refs, backup: backup, restore: restore };
})();
