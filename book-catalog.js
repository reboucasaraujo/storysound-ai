(() => {
  const get = id => document.getElementById(id);
  const panel = get('bookshelf');
  if (!panel) return;

  const search = get('book-search');
  const select = get('book-choice');
  const status = get('book-status');
  const suggestions = get('book-suggestions');
  const preview = get('book-preview');
  const previewButtons = get('book-preview-buttons');
  const previewStatus = get('book-preview-status');
  const confirm = get('confirm-book');
  const source = get('book-source');
  const storageKey = 'storysound.book';
  const engineSound = {
    aves: 'passaros', ondas: 'mar', batida: 'batidas', madeira: 'porta',
    respingo: 'agua', cavalos: 'cavalo', grito_fantasma: 'fantasma'
  };
  const playable = new Set([
    'latido', 'uivo', 'batidas', 'passos', 'porta', 'passaros', 'trovao', 'chuva',
    'mar', 'gato', 'agua', 'campainha', 'papel', 'folhas', 'aplausos',
    'vento', 'sino', 'cavalo', 'risada', ...Object.keys(window.StorySoundExpanded || {})
  ]);

  let books = [];
  let descriptions = {};
  let selected;
  let pending;
  let preferences = new Set();
  let player;
  let previewRequest;
  let reading = false;
  let dictating = false;

  function updatePreviewStatus(text) {
    previewStatus.textContent = text;
    previewStatus.hidden = !text;
  }

  function stopPreview() {
    previewRequest?.abort();
    previewRequest = undefined;
    updatePreviewStatus('');
  }

  function syncPreview() {
    const blocked = reading || dictating;
    preview.disabled = blocked || !player;
    if (blocked) stopPreview();
    if (!preview.hidden && blocked) updatePreviewStatus('Encerre a leitura ou o ditado para ouvir as prévias.');
    else if (!previewRequest) updatePreviewStatus('');
  }

  previewButtons.onclick = async event => {
    const button = event.target.closest('button[data-sound]');
    if (!button || preview.disabled) return;
    stopPreview();
    const request = new AbortController();
    previewRequest = request;
    updatePreviewStatus('Ouvindo ' + button.dataset.label.toLowerCase() + '…');
    try {
      await player(button.dataset.sound, request.signal);
      if (previewRequest === request) updatePreviewStatus('');
    } catch (error) {
      if (previewRequest === request) updatePreviewStatus(error.message || 'Não foi possível ouvir a gravação.');
    } finally {
      if (previewRequest === request) previewRequest = undefined;
    }
  };

  function normalize(text) {
    return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function renderOptions() {
    const words = normalize(search.value).split(' ').filter(Boolean);
    const matches = books.filter(book => words.every(word => book.key.includes(word)));
    const items = matches.slice(0, 30);
    if (selected && !items.includes(selected)) items.unshift(selected);
    select.replaceChildren(new Option('Sem livro selecionado', ''));
    for (const book of items) select.add(new Option(book.titulo + ' · ' + book.grupo, String(book.id)));
    select.value = selected ? String(selected.id) : '';
    get('book-count').textContent = words.length
      ? matches.length + ' título(s) encontrado(s)' + (matches.length > 30 ? '. Refine a busca para ver os demais.' : '.')
      : books.length + ' livros. Digite parte do título para buscar.';
  }

  function choose(book) {
    stopPreview();
    selected = book;
    pending = undefined;
    confirm.hidden = true;
    preferences = new Set((book?.sons || []).map(name => engineSound[name] || name));
    try {
      if (book) localStorage.setItem(storageKey, String(book.id));
      else localStorage.removeItem(storageKey);
    } catch {}
    status.textContent = book ? 'Livro selecionado: ' + book.titulo : '';
    const available = new Map();
    for (const name of book?.sons || []) {
      const sound = engineSound[name] || name;
      if (playable.has(sound) && !available.has(sound)) available.set(sound, descriptions[name]);
    }
    const other = book?.sons.filter(name => !playable.has(engineSound[name] || name)) || [];
    preview.hidden = !available.size;
    previewButtons.replaceChildren(...Array.from(available, ([sound, label]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.sound = sound;
      button.dataset.label = label;
      button.textContent = '▶ ' + label;
      button.setAttribute('aria-label', 'Ouvir ' + label.toLowerCase());
      return button;
    }));
    syncPreview();
    suggestions.replaceChildren();
    if (other.length) {
      const paragraph = document.createElement('p');
      const heading = document.createElement('strong');
      heading.textContent = 'Ainda sem gravação';
      paragraph.append(heading, document.createElement('br'), other.map(name => descriptions[name]).join(', ') + '.');
      suggestions.append(paragraph);
    }
    source.hidden = true;
    if (book?.fonte) {
      try {
        const link = new URL(book.fonte);
        if (link.protocol === 'https:') {
          source.href = link.href;
          source.hidden = false;
        }
      } catch {}
    }
    renderOptions();
  }

  search.oninput = renderOptions;
  select.onchange = () => choose(books.find(book => String(book.id) === select.value));
  confirm.onclick = () => { if (pending) choose(pending); };

  window.StorySoundBooks = {
    setPreviewPlayer(play) { player = play; syncPreview(); },
    setReading(value) { reading = value; syncPreview(); },
    setDictating(value) { dictating = value; syncPreview(); },
    stopPreview,
    prefers: effect => preferences.has(effect),
    offer(text) {
      const title = normalize(text).match(/^(?:vou ler(?: o livro)?|estou lendo(?: o livro)?|(?:o livro|a historia) se chama) (.+)$/)?.[1];
      if (!title) return false;
      const book = books.find(entry => entry.key === title);
      if (!book) return false;
      if (selected === book) return true;
      pending = book;
      panel.open = true;
      confirm.hidden = false;
      confirm.textContent = 'Usar ' + book.titulo;
      return true;
    }
  };

  fetch(new URL('./book-catalog.json?v=0713', document.currentScript.src)).then(response => {
    if (!response.ok) throw new Error();
    return response.json();
  }).then(data => {
    books = data.livros.map(book => ({ ...book, key: normalize(book.titulo) }))
      .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR'));
    descriptions = data.sons;
    const titles = get('profile-titles');
    if (titles) titles.replaceChildren(...books.map(book => new Option(book.titulo)));
    search.disabled = false;
    select.disabled = false;
    let saved;
    try { saved = localStorage.getItem(storageKey); } catch {}
    choose(books.find(book => String(book.id) === saved));
  }).catch(() => {
    status.textContent = 'O catálogo está indisponível. A leitura comum continua disponível.';
  });
})();
