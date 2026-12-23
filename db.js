// Everything is stored on the device in one IndexedDB "items" store.
// Each item has: id, type (note, snippet, file, goal, session), updated.
const db = (() => {
  let ready;
  function open() {
    ready ||= new Promise((resolve, reject) => {
      const req = indexedDB.open('kaneyvault', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('items', { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return ready;
  }
  async function run(mode, action) {
    const conn = await open();
    return new Promise((resolve, reject) => {
      const tx = conn.transaction('items', mode);
      const req = action(tx.objectStore('items'));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }
  return {
    all: async type => (await run('readonly', s => s.getAll()))
      .filter(i => !type || i.type === type)
      .sort((a, b) => b.updated - a.updated),
    get: id => run('readonly', s => s.get(id)),
    put: item => run('readwrite', s => s.put(item)),
    putMany: items => run('readwrite', s => { items.forEach(i => s.put(i)); }),
    remove: id => run('readwrite', s => s.delete(id)),
  };
})();
