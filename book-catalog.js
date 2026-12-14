(() => {
  const get = id => document.getElementById(id);
  const panel = get('bookshelf');
  if (!panel) return;

  const search = get('book-search');
  const select = get('book-choice');
  const status = get('book-status');
  const suggestions = get('book-suggestions');
  const confirm = get('confirm-book');
  const source = get('book-source');
  const storageKey = 'storysound.book';
  const engineSound = {
    aves: 'passaros', ondas: 'mar', batida: 'batidas', madeira: 'porta',
    respingo: 'agua', cavalos: 'cavalo'
  };
  const playable = new Set([
    'latido', 'uivo', 'batidas', 'passos', 'porta', 'passaros', 'trovao', 'chuva',
    'mar', 'gato', 'agua', 'campainha', 'papel', 'folhas', 'aplausos',
    'vento', 'sino', 'cavalo', 'risada'
  ]);

  let books = [];
  let descriptions = {};
  let selected;
  let pending;
  let preferences = new Set();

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
    selected = book;
    pending = undefined;
    confirm.hidden = true;
    preferences = new Set((book?.sons || []).map(name => engineSound[name] || name));
    try {
      if (book) localStorage.setItem(storageKey, String(book.id));
      else localStorage.removeItem(storageKey);
    } catch {}
    status.textContent = book ? 'Livro selecionado: ' + book.titulo : '';
    const available = book?.sons.filter(name => playable.has(engineSound[name] || name)) || [];
    const other = book?.sons.filter(name => !playable.has(engineSound[name] || name)) || [];
    suggestions.replaceChildren();
    for (const [heading, names] of [['Sons disponíveis', available], ['Outros sons sugeridos pelo catálogo', other]]) {
      if (!names.length) continue;
      const paragraph = document.createElement('p');
      paragraph.textContent = heading + ': ' + names.map(name => descriptions[name]).join(', ') + '.';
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

  fetch(new URL('./book-catalog.json?v=050', document.currentScript.src)).then(response => {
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
