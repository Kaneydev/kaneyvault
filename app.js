const view = document.querySelector('#view');

// ---------- helpers ----------
// Builds elements safely: user text is never treated as HTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return node;
}
const newItem = (type, data) => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), type, updated: Date.now(), ...data });
const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });
const card = (...c) => el('div', { className: 'card' }, ...c);
const muted = text => el('div', { className: 'muted', textContent: text });
const matches = (item, q) => [item.title, item.body, item.tags, item.name].join(' ').toLowerCase().includes(q.toLowerCase());

function toast(message) { alert(message); }

async function removeItem(item, then) {
  if (!confirm(`Delete "${item.title || item.name || 'this item'}"?`)) return;
  await db.remove(item.id);
  then();
}

// A search box with a list under it, used by notes, snippets and library.
function searchList(items, render) {
  const list = el('div');
  const draw = q => {
    const found = items.filter(i => matches(i, q));
    list.replaceChildren(...(found.length ? found.map(render) : [muted('Nothing here yet.')]));
  };
  const box = el('input', { type: 'search', placeholder: 'Search title, text or tags', oninput: e => draw(e.target.value) });
  draw('');
  return [box, list];
}

// ---------- pages ----------
const linkCard = (item, route) => el('a', { className: 'card', href: `#${route}/${item.id}` },
  el('strong', { textContent: item.title || 'Untitled' }),
  muted([item.tags, new Date(item.updated).toLocaleDateString()].filter(Boolean).join(' · ')));

async function home() {
  const items = await db.all();
  const recent = items.filter(i => i.type === 'note' || i.type === 'snippet').slice(0, 5);
  const hours = weekHours(items.filter(i => i.type === 'session'));
  const count = t => items.filter(i => i.type === t).length;
  return [
    el('h1', { textContent: 'Welcome back, Kaney' }),
    card(el('strong', { textContent: `${hours.toFixed(1)} hours studied in the last 7 days` }),
      muted(`${count('note')} notes · ${count('snippet')} snippets · ${count('file')} files`)),
    el('h2', { textContent: 'Recent' }),
    recent.length ? recent.map(i => linkCard(i, i.type === 'note' ? 'notes' : 'snippets')) : muted('Create your first note or snippet.'),
  ];
}

// Notes and snippets share one editor with auto-save.
async function writing(type, route, id) {
  const isCode = type === 'snippet';
  if (!id) {
    const items = await db.all(type);
    return [
      el('h1', { textContent: isCode ? 'Code snippets' : 'Notes' }),
      button(isCode ? '+ New snippet' : '+ New note', async () => {
        const item = newItem(type, { title: '', body: '', tags: '' });
        await db.put(item);
        location.hash = `${route}/${item.id}`;
      }, 'primary'),
      ...searchList(items, i => linkCard(i, route)),
    ];
  }
  const item = await db.get(id);
  if (!item) return [muted('Item not found.')];
  const status = muted('Saved automatically');
  const field = (key, tag, props) => el(tag, {
    ...props, value: item[key] || '',
    oninput: async e => {
      item[key] = e.target.value;
      item.updated = Date.now();
      try { await db.put(item); status.textContent = 'Saved'; }
      catch { status.textContent = 'Not saved. Storage may be full.'; }
    },
  });
  return [
    el('a', { href: `#${route}`, textContent: '← Back', className: 'muted' }),
    field('title', 'input', { placeholder: 'Title' }),
    field('tags', 'input', { placeholder: isCode ? 'Language and tags, e.g. javascript, array' : 'Folder or tags' }),
    field('body', 'textarea', { placeholder: isCode ? 'Paste your code' : 'Write here', className: isCode ? 'code' : '', spellcheck: !isCode }),
    status,
    isCode && button('Copy code', async () => {
      try { await navigator.clipboard.writeText(item.body); toast('Copied'); }
      catch { toast('Copy failed. Select the text and copy it.'); }
    }, 'primary'),
    button('Delete', () => removeItem(item, () => { location.hash = route; })),
  ];
}

function openFile(item) {
  const url = URL.createObjectURL(item.blob);
  el('a', { href: url, download: item.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function library() {
  const items = await db.all('file');
  const tags = el('input', { placeholder: 'Tags for new files, e.g. docs, react' });
  const picker = el('input', {
    type: 'file', multiple: true,
    onchange: async () => {
      try {
        for (const f of picker.files) {
          await db.put(newItem('file', { title: f.name, name: f.name, tags: tags.value, blob: f, page: '' }));
        }
      } catch { toast('Could not save. Your storage may be full.'); }
      render();
    },
  });
  return [
    el('h1', { textContent: 'Library' }),
    muted('Add PDFs and saved docs while online. They stay on this device.'),
    tags, picker,
    ...searchList(items, f => card(
      el('strong', { textContent: f.name }),
      muted([f.tags, `${(f.blob.size / 1048576).toFixed(2)} MB`].filter(Boolean).join(' · ')),
      el('input', { placeholder: 'Bookmark: page or chapter you stopped at', value: f.page || '',
        onchange: e => { f.page = e.target.value; db.put(f); } }),
      button('Open', () => openFile(f), 'primary'),
      button('Delete', () => removeItem(f, render)),
    )),
  ];
}

const DAY = 86400000;
const weekHours = sessions => sessions.filter(s => Date.now() - s.updated < 7 * DAY).reduce((sum, s) => sum + s.minutes, 0) / 60;

async function learn() {
  const [goals, sessions] = await Promise.all([db.all('goal'), db.all('session')]);
  const started = Number(localStorage.getItem('kv-timer'));
  const topic = el('input', { placeholder: 'What are you studying?', value: localStorage.getItem('kv-topic') || '',
    oninput: e => localStorage.setItem('kv-topic', e.target.value) });
  const save = async minutes => {
    await db.put(newItem('session', { title: topic.value || 'Study session', minutes }));
    localStorage.removeItem('kv-topic');
    render();
  };
  const manual = el('input', { type: 'number', min: 1, max: 1440, placeholder: 'Or enter minutes' });
  const goal = el('input', { placeholder: 'New goal or milestone' });
  const hours = weekHours(sessions);
  const target = Number(localStorage.getItem('kv-target')) || 20;
  return [
    el('h1', { textContent: 'Learning tracker' }),
    card(el('strong', { textContent: `${hours.toFixed(1)} of ${target} hours in the last 7 days` }),
      el('progress', { max: target, value: hours }),
      button('Change weekly target', () => {
        const n = Number(prompt('Hours per week', target));
        if (n > 0) { localStorage.setItem('kv-target', n); render(); }
      })),
    topic,
    started ? muted(`Timer started at ${new Date(started).toLocaleTimeString()}`) : null,
    button(started ? 'Stop and save' : 'Start focus timer', () => {
      if (!started) { localStorage.setItem('kv-timer', Date.now()); return render(); }
      localStorage.removeItem('kv-timer');
      save(Math.max(1, Math.round((Date.now() - started) / 60000)));
    }, 'primary'),
    manual,
    button('Add minutes', () => {
      const n = Number(manual.value);
      if (n >= 1 && n <= 1440) save(Math.round(n)); else toast('Enter 1 to 1440 minutes.');
    }),
    el('h2', { textContent: 'Goals' }), goal,
    button('Add goal', async () => {
      if (!goal.value.trim()) return;
      await db.put(newItem('goal', { title: goal.value.trim(), done: false }));
      render();
    }),
    ...goals.map(g => card(
      el('div', { textContent: `${g.done ? '✅' : '⬜'} ${g.title}` }),
      button(g.done ? 'Reopen' : 'Done', async () => { g.done = !g.done; await db.put(g); render(); }),
      button('Delete', () => removeItem(g, render)))),
    el('h2', { textContent: 'History' }),
    ...sessions.slice(0, 30).map(s => card(
      el('strong', { textContent: s.title }),
      muted(`${s.minutes} min · ${new Date(s.updated).toLocaleDateString()}`),
      button('Delete', () => removeItem(s, render)))),
  ];
}

// ---------- backup ----------
const toDataUrl = blob => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

async function exportData() {
  const items = await db.all();
  for (const i of items) if (i.blob) i.blob = await toDataUrl(i.blob);
  const file = new Blob([JSON.stringify({ app: 'kaneyvault', items })], { type: 'application/json' });
  openFile({ blob: file, name: `kaneyvault-backup-${new Date().toISOString().slice(0, 10)}.json` });
}

async function importData(file) {
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'kaneyvault' || !Array.isArray(data.items)) throw new Error('wrong file');
    for (const i of data.items) {
      if (!i.id || !i.type) throw new Error('bad item');
      if (i.type === 'file') {
        if (!String(i.blob).startsWith('data:')) throw new Error('bad file');
        i.blob = await (await fetch(i.blob)).blob();
      }
    }
    await db.putMany(data.items);
    toast(`Restored ${data.items.length} items.`);
  } catch {
    toast('Restore failed. Choose a KaneyVault backup file.');
  }
  render();
}

async function settings() {
  const est = await navigator.storage?.estimate?.();
  const safe = await navigator.storage?.persisted?.();
  const restore = el('input', { type: 'file', accept: '.json', onchange: () => importData(restore.files[0]) });
  return [
    el('h1', { textContent: 'Settings' }),
    button('Switch dark / light', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      localStorage.setItem('kv-theme', next);
    }),
    card(muted(est ? `Storage used: ${(est.usage / 1048576).toFixed(1)} MB` : 'Storage size unavailable'),
      muted(safe ? 'Protected from automatic cleanup' : 'Not yet protected from automatic cleanup. Export backups often.')),
    el('h2', { textContent: 'Backup' }),
    button('Export all data', exportData, 'primary'),
    muted('Restore from a backup file (same items are overwritten):'), restore,
    el('h2', { textContent: 'About' }),
    muted('KaneyVault 0.1. Data stays on this device. No account, no tracking. AI assistant is not included in this version.'),
  ];
}

// ---------- router ----------
const pages = {
  home, library, learn, settings,
  notes: id => writing('note', 'notes', id),
  snippets: id => writing('snippet', 'snippets', id),
};
let latest = 0;
async function render() {
  const turn = ++latest;
  const [name, id] = location.hash.slice(1).split('/');
  const route = Object.hasOwn(pages, name) ? name : 'home';
  let content;
  try { content = await pages[route](id); }
  catch (error) { console.error(error); content = [muted('Something went wrong. Reload the app.')]; }
  if (turn !== latest) return; // the user already moved to another page
  view.replaceChildren(...content.flat().filter(Boolean));
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('active', a.hash === `#${route}`));
}

function showNetwork() {
  document.querySelector('#net').textContent = navigator.onLine ? '● Online' : '○ Offline';
}

document.documentElement.dataset.theme = localStorage.getItem('kv-theme') || 'dark';
addEventListener('hashchange', render);
addEventListener('online', showNetwork);
addEventListener('offline', showNetwork);
showNetwork();
render();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
