(() => {
  const $ = id => document.getElementById(id);
  const key = 'storysound.reading-profiles.v1';
  const guideKey = 'storysound.guided-draft.v1';
  const effects = {
    latido:'Latido', uivo:'Uivo', batidas:'Batidas na porta', passos:'Passos',
    porta:'Porta rangendo', passaros:'Pássaros', trovao:'Trovão', chuva:'Chuva',
    mar:'Mar', gato:'Miado', agua:'Respingo', campainha:'Campainha',
    papel:'Papel', folhas:'Folhas', aplausos:'Aplausos', sino:'Sino',
    cavalo:'Galope', risada:'Risada', vento:'Vento ambiente', 'vento-rajada':'Rajada'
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
  let draft;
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
      item.textContent = scene.anchor + ' → ' + (sceneSounds(scene).map(sound => effects[sound]).join(', ') || 'Sem som') + ' ';
      for (const [caption, action] of [
        ['Editar', () => {
          $('profile-anchor').value = scene.anchor;
          $('profile-variants').value = scene.variants.join('\n');
          $('profile-effect').value = sceneSounds(scene)[0] || '';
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
    $('profile-guide-edit').hidden = !saved?.scenes.length ||
      saved.text !== saved.scenes.map(scene => scene.anchor).join('\n');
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
  $('profile-effect').add(new Option('Sem som', 'silent'));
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
    if (!normalize(anchor) || (!Object.hasOwn(effects, effect) && effect !== 'silent')) {
      status('Informe a frase de referência e escolha um som.');
      return;
    }
    const variants = $('profile-variants').value.split('\n').map(line => line.trim()).filter(line => normalize(line));
    const index = Number($('profile-add').dataset.index ?? draft.scenes.length);
    const rest = draft.scenes[index] ? sceneSounds(draft.scenes[index]).slice(1) : [];
    draft.scenes[index] = { anchor, sounds:effect === 'silent' ? [] : [...new Set([effect, ...rest])], variants };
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
    $('guide-finish').hidden = !guided.parts.length;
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
  $('profile-guide-edit').onclick = () => {
    if (guided) { status('Conclua ou descarte o rascunho guiado aberto antes de revisar outro.'); return; }
    const saved = profiles.find(profile => profile.id === draft.id);
    if (!saved) return;
    guided = {
      id:saved.id, title:saved.title, edition:saved.edition,
      parts:saved.scenes.map(scene => ({
        raw:scene.variants[0] || scene.anchor, text:scene.anchor, sounds:[...sceneSounds(scene)], reviewed:true,
        variants:scene.variants.slice(1)
      }))
    };
    saveGuide();
    showGuide();
    showPart(0);
    $('profile-review').open = false;
    $('guide-title').focus();
  };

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
    pauseGuide(async () => {
      try {
        guideStatus('Ouvindo ' + effects[sound] + '…');
        await preview(sound);
        guideStatus('Prévia encerrada. Toque em Retomar leitura para continuar.');
      } catch {
        guideStatus('Não foi possível ouvir esse som. Confira os controles de volume.');
      } finally {
        previewing = false;
        guideButton();
      }
    });
  }

  function resumeGuide() {
    const speech = new Engine();
    guidedSpeech = recognizer = speech;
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
    const profile = {
      id:guided.id, title:guided.title.trim(), edition:guided.edition.trim(),
      text:guided.parts.map(part => part.text.trim()).join('\n'),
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
    open(profile.id);
  };
  if (guided) showGuide();

  $('profile-mic').disabled = typeof Engine !== 'function';
  $('profile-mic').onclick = () => {
    if (guidedSpeech || previewing) { status('Pause a leitura guiada antes de ditar aqui.'); return; }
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
  open('');
})();
