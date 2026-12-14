(() => {
  const $ = id => document.getElementById(id);
  const key = 'storysound.reading-profiles.v1';
  const effects = {
    latido:'Latido', uivo:'Uivo', batidas:'Batidas na porta', passos:'Passos',
    porta:'Porta rangendo', passaros:'Pássaros', trovao:'Trovão', chuva:'Chuva',
    mar:'Mar', gato:'Miado', agua:'Respingo', campainha:'Campainha',
    papel:'Papel', folhas:'Folhas', aplausos:'Aplausos', sino:'Sino',
    cavalo:'Galope', risada:'Risada', vento:'Vento ambiente', 'vento-rajada':'Rajada'
  };
  const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const contains = (text, phrase) => (' ' + text + ' ').includes(' ' + phrase + ' ');
  const nonEmpty = value => typeof value === 'string' && Boolean(value.trim());
  const label = profile => [profile.title, profile.edition].filter(Boolean).join(' · ');
  const valid = profile => profile && nonEmpty(profile.id) && nonEmpty(profile.title) &&
    typeof profile.edition === 'string' && typeof profile.text === 'string' && Array.isArray(profile.scenes) &&
    profile.scenes.every(scene => scene && nonEmpty(scene.anchor) && normalize(scene.anchor) &&
      Array.isArray(scene.variants) && scene.variants.every(variant => nonEmpty(variant) && normalize(variant)) &&
      Object.hasOwn(effects, scene.effect));
  let profiles = [];
  let draft;
  let forced = '';
  let session;
  let reading = false;
  let recognizer;
  let matching;
  const status = message => { $('profile-status').textContent = message; };

  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(saved) || !saved.every(valid)) throw new Error();
    profiles = saved;
  } catch {
    status('Não foi possível abrir os perfis salvos neste navegador.');
  }

  function save(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      status('O navegador não conseguiu salvar. Exporte o backup para preservar os dados.');
      return false;
    }
    profiles = next;
    return true;
  }

  function options() {
    const fill = (select, first, value) => {
      select.replaceChildren(new Option(first, ''));
      for (const profile of profiles) select.add(new Option(label(profile), profile.id));
      select.value = profiles.some(profile => profile.id === value) ? value : '';
    };
    fill($('profile-use'), 'Automático', forced);
    fill($('profile-open'), 'Novo perfil', draft?.id || '');
  }

  function showScenes() {
    const list = $('profile-scenes');
    list.replaceChildren();
    draft.scenes.forEach((scene, index) => {
      const item = document.createElement('li');
      item.textContent = scene.anchor + ' → ' + effects[scene.effect] + ' ';
      for (const [caption, action] of [
        ['Editar', () => {
          $('profile-anchor').value = scene.anchor;
          $('profile-variants').value = scene.variants.join('\n');
          $('profile-effect').value = scene.effect;
          $('profile-add').dataset.index = index;
          $('profile-add').textContent = 'Atualizar cena';
        }],
        ['Remover', () => { draft.scenes.splice(index, 1); clearScene(); showScenes(); }]
      ]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = caption;
        button.onclick = action;
        item.append(button);
      }
      list.append(item);
    });
  }

  function clearScene() {
    $('profile-anchor').value = '';
    $('profile-variants').value = '';
    $('profile-effect').value = '';
    delete $('profile-add').dataset.index;
    $('profile-add').textContent = 'Marcar cena';
  }

  function open(id) {
    const saved = profiles.find(record => record.id === id);
    draft = saved ? structuredClone(saved) : { id: crypto.randomUUID(), title:'', edition:'', text:'', scenes:[] };
    $('profile-title').value = draft.title;
    $('profile-edition').value = draft.edition;
    $('profile-text').value = draft.text;
    clearScene();
    showScenes();
    options();
  }

  function currentDraft() {
    return {
      ...draft, title:$('profile-title').value.trim(), edition:$('profile-edition').value.trim(),
      text:$('profile-text').value
    };
  }

  function suggest(text) {
    const sound = matching?.(text).find(effect => Object.hasOwn(effects, effect));
    if (sound) $('profile-effect').value = sound;
    return sound;
  }

  function stopDictation() {
    if (recognizer) {
      recognizer.stop();
      $('profile-mic').disabled = true;
    }
  }

  $('profile-open').onchange = event => {
    const id = event.target.value;
    if (recognizer) { options(); return; }
    const old = profiles.find(profile => profile.id === draft.id);
    const dirty = old ? JSON.stringify(old) !== JSON.stringify(currentDraft()) :
      currentDraft().title || currentDraft().text || currentDraft().edition || draft.scenes.length;
    if (!dirty || window.confirm('Descartar alterações sem salvar?')) open(id);
    else options();
  };
  $('profile-use').onchange = event => { forced = event.target.value; };
  $('profile-use').disabled = false;
  for (const [name, caption] of Object.entries(effects)) $('profile-effect').add(new Option(caption, name));
  $('profile-anchor').onchange = event => suggest(event.target.value);
  $('profile-from-text').onclick = () => {
    const area = $('profile-text');
    const selected = area.value.slice(area.selectionStart, area.selectionEnd).trim();
    if (!selected) { status('Selecione algumas palavras da transcrição para marcar a cena.'); return; }
    $('profile-anchor').value = selected;
    suggest(selected);
  };
  $('profile-add').onclick = () => {
    const anchor = $('profile-anchor').value.trim();
    const effect = $('profile-effect').value;
    if (!normalize(anchor) || !Object.hasOwn(effects, effect)) {
      status('Informe a frase de referência e escolha um som.');
      return;
    }
    const variants = $('profile-variants').value.split('\n').map(line => line.trim()).filter(line => normalize(line));
    const index = Number($('profile-add').dataset.index ?? draft.scenes.length);
    draft.scenes[index] = { anchor, effect, variants };
    clearScene();
    showScenes();
    status('Cena marcada. Salve o perfil para usar na leitura.');
  };
  $('profile-save').onclick = () => {
    const profile = currentDraft();
    if (!profile.title) { status('Informe o título antes de salvar.'); return; }
    const next = [...profiles.filter(item => item.id !== profile.id), structuredClone(profile)];
    if (save(next)) { options(); status('Perfil salvo neste navegador.'); }
  };
  $('profile-export').onclick = () => {
    const profile = currentDraft();
    const items = valid(profile) ? [...profiles.filter(item => item.id !== profile.id), profile] : profiles;
    const file = new Blob([JSON.stringify({ version:1, profiles:items }, null, 2)], { type:'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'storysound-perfis.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  $('profile-import').onchange = async event => {
    const input = event.target;
    try {
      const file = input.files[0];
      if (!file) return;
      if (file.size > 5e6) throw new Error();
      const backup = JSON.parse(await file.text());
      if (backup.version !== 1 || !Array.isArray(backup.profiles) || !backup.profiles.every(valid)) throw new Error();
      const records = new Map(profiles.map(profile => [profile.id, profile]));
      for (const profile of backup.profiles) {
        const collision = records.get(profile.id);
        if (collision && JSON.stringify(collision) !== JSON.stringify(profile)) {
          const id = crypto.randomUUID();
          records.set(id, { ...profile, id });
        } else records.set(profile.id, profile);
      }
      if (save([...records.values()])) { options(); status('Backup importado.'); }
    } catch { status('Arquivo de backup inválido ou grande demais.'); }
    finally { input.value = ''; }
  };
  const Engine = window.SpeechRecognition || window.webkitSpeechRecognition;
  $('profile-mic').disabled = typeof Engine !== 'function';
  $('profile-mic').onclick = () => {
    if (recognizer) { stopDictation(); return; }
    if (reading) { status('Encerre a leitura antes de começar o ditado.'); return; }
    const speech = new Engine();
    recognizer = speech;
    speech.lang = 'pt-BR';
    speech.continuous = true;
    speech.onresult = event => {
      if (recognizer !== speech) return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (!event.results[i].isFinal) continue;
        const text = event.results[i][0].transcript.trim();
        if (!text) continue;
        const area = $('profile-text');
        area.value += (area.value ? '\n' : '') + text;
        if (!$('profile-anchor').value) {
          $('profile-anchor').value = text;
          const sound = suggest(text);
          if (sound) status('Sugestão de som: ' + effects[sound] + '.');
          else $('profile-anchor').value = '';
        }
      }
    };
    speech.onerror = event => status('Ditado interrompido: ' + event.error + '.');
    speech.onend = () => {
      recognizer = null;
      $('profile-mic').disabled = false;
      $('profile-mic').textContent = 'Ditar texto';
    };
    try { speech.start(); $('profile-mic').textContent = 'Encerrar ditado'; }
    catch { speech.onend(); status('Não foi possível iniciar o ditado.'); }
  };

  function reset() {
    const chosen = profiles.find(profile => profile.id === forced);
    session = { profile:chosen, manual:Boolean(chosen), next:0, previous:'' };
  }

  function match(clause) {
    const normalized = normalize(clause);
    if (!session || !normalized) return null;
    const combined = [session.previous, normalized].filter(Boolean).join(' ');
    const fits = anchor => contains(combined, anchor) && !contains(session.previous, anchor);
    let index;
    let recovered = false;
    if (session.profile) {
      const scenes = session.profile.scenes;
      index = scenes.findIndex((scene, i) => i >= session.next && fits(normalize(scene.anchor)));
      const expected = scenes[session.next];
      if (index < 0 && expected?.variants.some(variant => fits(normalize(variant)))) {
        index = session.next;
        recovered = true;
      }
    } else {
      const candidates = profiles.flatMap(profile => profile.scenes.flatMap((scene, i) => {
        const anchor = normalize(scene.anchor);
        return anchor.split(' ').length >= 5 && fits(anchor) ? [{ profile, index:i }] : [];
      }));
      if (candidates.length === 1) ({ profile:session.profile, index } = candidates[0]);
    }
    session.previous = normalized.split(' ').slice(-18).join(' ');
    if (!session.profile || index === undefined || index < 0) return null;
    session.next = index + 1;
    return {
      effect:session.profile.scenes[index].effect,
      detail:label(session.profile) + ' · ' + (session.manual ? 'manual' : 'inferido') +
        ' · cena ' + (index + 1) + (recovered ? ' · variante reconhecida' : ' · frase de referência')
    };
  }

  window.StorySoundProfiles = {
    reset, match, isDictating:() => Boolean(recognizer),
    hasProfiles:() => profiles.some(profile => profile.scenes.length),
    setReading:value => { reading = value; $('profile-use').disabled = value; }, setSuggestions:fn => { matching = fn; }
  };
  open('');
})();
