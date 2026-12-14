(() => {
  const $ = id => document.getElementById(id);
  const key = 'storysound.reading-profiles.v1';
  const guideKey = 'storysound.guided-draft.v1';
  const effects = {
    latido:'Latido', uivo:'Uivo', batidas:'Batidas na porta', passos:'Passos',
    porta:'Porta rangendo', passaros:'Pássaros', trovao:'Trovão', chuva:'Chuva',
    mar:'Mar', gato:'Miado', agua:'Respingo', campainha:'Campainha',
    papel:'Papel', folhas:'Folhas', aplausos:'Aplausos', sino:'Sino',
    cavalo:'Galope', risada:'Risada', vento:'Vento ambiente', 'vento-rajada':'Rajada',
    ...Object.fromEntries(Object.entries(window.StorySoundExpanded || {}).map(([name, sound]) => [name, sound.label]))
  };
  const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const nonEmpty = value => typeof value === 'string' && Boolean(value.trim());
  const label = profile => [profile.title, profile.edition].filter(Boolean).join(' · ');
  const sceneSounds = scene => scene.sounds ?? [scene.effect];
  const valid = profile => profile && nonEmpty(profile.id) && nonEmpty(profile.title) &&
    typeof profile.edition === 'string' && typeof profile.text === 'string' && Array.isArray(profile.scenes) &&
    profile.scenes.every(scene => scene && nonEmpty(scene.anchor) && normalize(scene.anchor) &&
      Array.isArray(scene.variants) && scene.variants.every(variant => nonEmpty(variant) && normalize(variant)) &&
      (scene.sounds === undefined ? Object.hasOwn(effects, scene.effect) :
        Array.isArray(scene.sounds) && scene.sounds.every(sound => Object.hasOwn(effects, sound))));
  let profiles = [];
  let forced = '';
  let session;
  let reading = false;
  let recognizer;
  let matching;
  let preview;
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
    const select = $('profile-use');
    select.replaceChildren(new Option('Automático', ''));
    for (const profile of profiles) select.add(new Option(label(profile), profile.id));
    select.value = forced;
    $('profile-choice').hidden = !profiles.length;

    const books = $('profile-books');
    books.replaceChildren();
    if (!profiles.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Nenhum livro cadastrado neste navegador.';
      books.append(empty);
    }
    for (const profile of profiles) {
      const row = document.createElement('div');
      row.append(control(label(profile), () => editProfile(profile), 'Editar ' + label(profile)));
      books.append(row);
    }
    $('profile-export').disabled = !profiles.length;
  }

  $('profile-use').onchange = event => { forced = event.target.value; };
  $('profile-export').onclick = () => {
    const file = new Blob([JSON.stringify({ version:1, profiles }, null, 2)], { type:'application/json' });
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
  let guided;
  let current = -1;
  let guidedSpeech;
  let keepListening = false;
  let afterPause;
  let previewing = false;
  const guideStatus = message => { $('guide-status').textContent = message; };
  const canDictate = typeof Engine === 'function';

  try {
    const stored = JSON.parse(localStorage.getItem(guideKey) || 'null');
    if (stored && nonEmpty(stored.id) && typeof stored.title === 'string' &&
        typeof stored.edition === 'string' && Array.isArray(stored.parts) &&
        stored.parts.every(part => part && nonEmpty(part.raw) && typeof part.text === 'string' &&
          typeof part.reviewed === 'boolean' && Array.isArray(part.sounds) &&
          part.sounds.every(sound => Object.hasOwn(effects, sound)))) guided = stored;
  } catch {}

  function saveGuide() {
    try { localStorage.setItem(guideKey, JSON.stringify(guided)); }
    catch { guideStatus('O rascunho continua aberto, mas o navegador não conseguiu gravá-lo.'); }
  }

  function guideButton() {
    const button = $('guide-mic');
    button.disabled = !canDictate || previewing || (Boolean(guidedSpeech) && !keepListening);
    button.textContent = guidedSpeech ? 'Pausar leitura' :
      guided.parts.length ? 'Retomar leitura' : 'Iniciar leitura';
    $('guide-finish').hidden = !guided.parts.length && !profiles.some(profile => profile.id === guided.id);
    $('guide-finish').disabled = previewing || Boolean(guidedSpeech);
    $('guide-flush').hidden = !guidedSpeech || !keepListening;
    $('guide-discard').disabled = previewing || Boolean(guidedSpeech);
  }

  function guideOptions() {
    const select = $('guide-position');
    select.replaceChildren(...guided.parts.map((part, index) => new Option(
      (index + 1) + '. ' + part.text.slice(0, 48) + (part.reviewed ? ' ✓' : ''), String(index))));
    select.value = String(current);
    const pending = guided.parts.filter(part => !part.reviewed).length;
    $('guide-progress').textContent = pending ? pending + ' trecho(s) para revisar' : 'Todos os trechos revisados';
    guideButton();
  }

  function control(caption, action, name) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = caption;
    if (name) button.setAttribute('aria-label', name);
    button.onclick = action;
    return button;
  }

  function renderSoundChoices(container, names) {
    const part = guided.parts[current];
    const rows = names.map(sound => {
      const row = document.createElement('div');
      row.className = 'preview-buttons';
      const chosen = part.sounds.includes(sound);
      const pick = control((chosen ? '✓ ' : '+ ') + effects[sound], () => {
        part.sounds = chosen ? part.sounds.filter(name => name !== sound) : [...part.sounds, sound];
        part.reviewed = false;
        saveGuide();
        guideOptions();
        renderSelections();
      });
      pick.setAttribute('aria-pressed', String(chosen));
      row.append(pick, control('Ouvir', () => hear(sound), 'Ouvir ' + effects[sound]));
      return row;
    });
    container.replaceChildren(...rows);
  }

  function renderLibrary() {
    const query = normalize($('guide-search').value);
    renderSoundChoices($('guide-results'), Object.keys(effects).filter(sound =>
      normalize(effects[sound]).includes(query)));
  }

  function renderSelections() {
    const part = guided.parts[current];
    const suggestions = [...new Set(matching?.(part.text) || [])]
      .filter(sound => Object.hasOwn(effects, sound)).slice(0, 5);
    $('guide-suggestions-title').textContent = suggestions.length ? 'Sons sugeridos' : 'Sem sugestão para este trecho';
    renderSoundChoices($('guide-suggestions'), suggestions);
    if ($('guide-library').open) renderLibrary();
    $('guide-order-title').hidden = !part.sounds.length;
    $('guide-order').replaceChildren(...part.sounds.map((sound, index) => {
      const item = document.createElement('li');
      item.textContent = effects[sound] + ' ';
      if (index) item.append(control('↑', () => {
        [part.sounds[index - 1], part.sounds[index]] = [part.sounds[index], part.sounds[index - 1]];
        part.reviewed = false;
        saveGuide();
        guideOptions();
        renderSelections();
      }, 'Mover ' + effects[sound] + ' para cima'));
      item.append(control('Remover', () => {
        part.sounds.splice(index, 1);
        part.reviewed = false;
        saveGuide();
        guideOptions();
        renderSelections();
      }, 'Remover ' + effects[sound]));
      return item;
    }));
  }

  function showPart(index) {
    current = index;
    $('guide-scene').hidden = index < 0;
    if (index >= 0) {
      $('guide-text').value = guided.parts[index].text;
      $('guide-search').value = '';
      $('guide-library').open = false;
      renderSelections();
    }
    guideOptions();
  }

  function showGuide() {
    $('guide').hidden = false;
    $('guide-new').hidden = true;
    $('guide-title').value = guided.title;
    $('guide-edition').value = guided.edition;
    $('guide-title').disabled = false;
    $('guide-edition').disabled = false;
    $('guide-original').hidden = guided.sourceText === undefined;
    $('guide-original-text').value = guided.sourceText ?? '';
    $('guide-original').open = false;
    const pending = guided.parts.findIndex(part => !part.reviewed);
    showPart(pending >= 0 ? pending : guided.parts.length - 1);
    if (!canDictate) guideStatus('O ditado está indisponível neste navegador. Abra o app no Chrome do Android.');
  }

  $('guide-new').onclick = () => {
    guided = { id:crypto.randomUUID(), title:'', edition:'', parts:[] };
    guideStatus('');
    showGuide();
    $('guide-title').focus();
  };
  function editProfile(saved) {
    if (guided) {
      guideStatus('Conclua ou descarte o rascunho aberto antes de editar outro livro.');
      return;
    }
    // Older profiles can have a full transcript independent of their short anchors.
    const separateText = saved.text !== saved.scenes.map(scene => scene.anchor).join('\n');
    guided = {
      id:saved.id, title:saved.title, edition:saved.edition,
      sourceText:separateText ? saved.text : undefined,
      parts:saved.scenes.map(scene => ({
        raw:scene.variants[0] || scene.anchor, text:scene.anchor, sounds:[...sceneSounds(scene)], reviewed:true,
        variants:scene.variants.slice(1), referenceOnly:separateText
      }))
    };
    saveGuide();
    guideStatus('');
    showGuide();
    if (guided.parts.length) showPart(0);
    $('profile-library').open = false;
    $('guide-title').focus();
  }

  function closeGuide() {
    try { localStorage.removeItem(guideKey); } catch {}
    guided = undefined;
    current = -1;
    $('guide').hidden = true;
    $('guide-new').hidden = false;
  }

  $('guide-discard').onclick = () => {
    if (recognizer || previewing || !window.confirm('Descartar este rascunho e suas alterações?')) return;
    closeGuide();
    guideStatus('Rascunho descartado.');
  };
  $('guide-title').oninput = event => { guided.title = event.target.value; saveGuide(); };
  $('guide-edition').oninput = event => { guided.edition = event.target.value; saveGuide(); };
  $('guide-original-text').oninput = event => { guided.sourceText = event.target.value; saveGuide(); };
  $('guide-position').onchange = event => showPart(Number(event.target.value));
  $('guide-library').ontoggle = () => { if (current >= 0 && $('guide-library').open) renderLibrary(); };
  $('guide-search').oninput = renderLibrary;
  $('guide-text').oninput = event => {
    const part = guided.parts[current];
    part.text = event.target.value;
    part.reviewed = false;
    saveGuide();
    guideOptions();
    renderSelections();
  };

  function reviewPart(silent) {
    const part = guided.parts[current];
    if (!normalize(part.text)) { guideStatus('Preencha o trecho antes de confirmar.'); return; }
    if (silent) part.sounds = [];
    part.reviewed = true;
    saveGuide();
    const pending = guided.parts.findIndex(item => !item.reviewed);
    showPart(pending >= 0 ? pending : current);
    guideStatus(keepListening ? 'Trecho confirmado. Continue lendo.' : 'Trecho confirmado.');
  }
  $('guide-confirm').onclick = () => reviewPart(false);
  $('guide-skip').onclick = () => reviewPart(true);

  function pauseGuide(next) {
    keepListening = false;
    afterPause = next;
    if (guidedSpeech) guidedSpeech.stop();
    else { afterPause = undefined; next?.(); }
    guideButton();
  }

  function hear(sound) {
    if (reading || previewing || (recognizer && recognizer !== guidedSpeech)) return;
    previewing = true;
    window.StorySoundBooks?.setDictating(true);
    pauseGuide(async () => {
      try {
        guideStatus('Ouvindo ' + effects[sound] + '…');
        await preview(sound);
        guideStatus('Prévia encerrada. Toque em Retomar leitura para continuar.');
      } catch {
        guideStatus('Não foi possível ouvir esse som. Confira os controles de volume.');
      } finally {
        previewing = false;
        window.StorySoundBooks?.setDictating(Boolean(recognizer));
        guideButton();
      }
    });
  }

  function resumeGuide() {
    const speech = new Engine();
    guidedSpeech = recognizer = speech;
    window.StorySoundBooks?.setDictating(true);
    speech.lang = 'pt-BR';
    speech.continuous = true;
    speech.interimResults = true;
    $('guide-flush').disabled = false;
    speech.onresult = event => {
      const wasReviewed = current < 0 || guided.parts[current].reviewed;
      const firstNew = guided.parts.length;
      const draftText = [];
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result.isFinal) {
          draftText.push(result[0].transcript);
          continue;
        }
        const sentences = result[0].transcript.match(/[^.!?]+[.!?]*/gu) || [];
        for (const sentence of sentences.map(text => text.trim()).filter(text => normalize(text))) {
          guided.parts.push({ raw:sentence, text:sentence, sounds:[], reviewed:false });
        }
      }
      $('guide-live').textContent = draftText.join(' ').trim();
      $('guide-live').hidden = !draftText.length;
      if (firstNew === guided.parts.length) return;
      saveGuide();
      if (wasReviewed) showPart(firstNew);
      else guideOptions();
    };
    speech.onerror = event => {
      keepListening = false;
      guideStatus('Leitura pausada (' + event.error + '). Seus trechos foram preservados.');
    };
    speech.onend = () => {
      $('guide-live').hidden = true;
      guidedSpeech = recognizer = null;
      if (keepListening) { resumeGuide(); return; }
      window.StorySoundBooks?.setDictating(previewing);
      const callback = afterPause;
      afterPause = undefined;
      guideButton();
      callback?.();
    };
    try { speech.start(); guideButton(); }
    catch { keepListening = false; speech.onend(); guideStatus('Não foi possível iniciar o microfone.'); }
  }

  $('guide-mic').onclick = () => {
    if (guidedSpeech) { pauseGuide(() => guideStatus('Leitura pausada.')); return; }
    if (reading || recognizer || previewing) { guideStatus('Encerre a outra reprodução ou leitura primeiro.'); return; }
    if (!guided.title.trim()) { guideStatus('Informe o título do livro.'); $('guide-title').focus(); return; }
    keepListening = true;
    guideStatus('Escutando. Leia e faça uma pausa entre os trechos.');
    resumeGuide();
  };
  $('guide-flush').onclick = () => {
    if (!guidedSpeech || !keepListening) return;
    $('guide-flush').disabled = true;
    guidedSpeech.stop();
  };

  $('guide-finish').onclick = () => {
    if (guided.parts.some(part => !part.reviewed)) {
      showPart(guided.parts.findIndex(part => !part.reviewed));
      guideStatus('Confirme ou marque Sem som nos trechos pendentes.');
      return;
    }
    const appended = guided.parts.filter(part => !part.referenceOnly).map(part => part.text.trim()).join('\n');
    const profile = {
      id:guided.id, title:guided.title.trim(), edition:guided.edition.trim(),
      text:[guided.sourceText, appended].filter(Boolean).join('\n'),
      scenes:guided.parts.map(part => ({
        anchor:part.text.trim(), sounds:part.sounds,
        variants:[...new Set([
          ...(normalize(part.raw) !== normalize(part.text) ? [part.raw] : []), ...(part.variants || [])
        ])]
      }))
    };
    if (!valid(profile)) { guideStatus('Confira o título e o texto antes de concluir.'); return; }
    if (!save([...profiles.filter(item => item.id !== profile.id), profile])) {
      guideStatus('Não foi possível salvar o perfil. O rascunho continua disponível.');
      return;
    }
    closeGuide();
    guideStatus('Livro salvo. As cenas estão prontas para a próxima leitura.');
    options();
  };
  if (guided) showGuide();

  function reset() {
    const chosen = profiles.find(profile => profile.id === forced);
    session = { profile:chosen, manual:Boolean(chosen), next:0, previous:'' };
  }

  function match(clause) {
    const normalized = normalize(clause);
    if (!session || !normalized) return [];
    const combined = ' ' + [session.previous, normalized].filter(Boolean).join(' ') + ' ';
    const boundary = session.previous.length + 1;
    session.previous = combined.trim().split(' ').slice(-90).join(' ');
    const locate = (anchor, from) => {
      const phrase = ' ' + normalize(anchor) + ' ';
      let at = combined.indexOf(phrase, from);
      if (at >= 0 && at + phrase.length - 1 <= boundary) {
        at = combined.indexOf(phrase, Math.max(at + 1, boundary - phrase.length + 2));
      }
      return at < 0 ? null : { at, end:at + phrase.length - 1 };
    };
    if (!session.profile) {
      const candidates = profiles.filter(profile => profile.scenes.some(scene =>
        normalize(scene.anchor).split(' ').length >= 5 && locate(scene.anchor, 0)));
      if (candidates.length !== 1) return [];
      session.profile = candidates[0];
    }

    const found = [];
    const scenes = session.profile.scenes;
    let position = 0;
    while (session.next < scenes.length) {
      let candidate;
      for (let index = session.next; index < scenes.length; index++) {
        const scene = scenes[index];
        const forms = index === session.next ? [scene.anchor, ...scene.variants] : [scene.anchor];
        forms.forEach((form, kind) => {
          const span = locate(form, position);
          if (span && (!candidate || span.at < candidate.at)) candidate = { ...span, index, kind };
        });
      }
      if (!candidate) break;
      const { index, kind, end } = candidate;
      position = end;
      session.next = index + 1;
      found.push({
        sounds:sceneSounds(scenes[index]),
        detail:label(session.profile) + ' · ' + (session.manual ? 'manual' : 'inferido') +
          ' · cena ' + (index + 1) + (kind ? ' · variante reconhecida' : ' · frase de referência')
      });
    }
    return found;
  }

  window.StorySoundProfiles = {
    reset, match, isDictating:() => Boolean(recognizer || previewing),
    hasProfiles:() => profiles.some(profile => profile.scenes.length),
    setReading:value => { reading = value; $('profile-use').disabled = value; },
    setSuggestions:fn => { matching = fn; },
    setPreview:fn => { preview = fn; }
  };
  options();
})();
