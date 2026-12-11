const $=id=>document.getElementById(id);let ctx,master,rec,active=false,ambientNode=null,ambientName='',last=new Map(),installPrompt;const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
function audio(){if(!ctx){ctx=new AudioContext();master=ctx.createGain();master.connect(ctx.destination)}ctx.resume();master.gain.value=+$('volume').value/100*.55}
function log(s){$('log').textContent=(new Date().toLocaleTimeString()+' — '+s+'\n'+$('log').textContent).slice(0,5000)}
function noise(seconds,filter=1200,level=.3,loop=false){let b=ctx.createBuffer(1,ctx.sampleRate*seconds,ctx.sampleRate),d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;let n=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();n.buffer=b;n.loop=loop;f.type='lowpass';f.frequency.value=filter;g.gain.value=level;n.connect(f).connect(g).connect(master);n.start();if(!loop){g.gain.setTargetAtTime(0,ctx.currentTime+seconds*.65,.12);n.stop(ctx.currentTime+seconds)}return {n,g}}
function tone(freq,end,dur,delay=0,type='sine',level=.3){let t=ctx.currentTime+delay,o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.setValueAtTime(freq,t);o.frequency.exponentialRampToValueAtTime(end,t+dur);g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(level,t+.025);g.gain.exponentialRampToValueAtTime(.001,t+dur);o.connect(g).connect(master);o.start(t);o.stop(t+dur)}
function playBark() {
  const bark = (delay, pitch) => {
    const start = ctx.currentTime + delay;
    const duration = 0.24;
    const oscillator = ctx.createOscillator();
    const resonance = ctx.createBiquadFilter();
    const envelope = ctx.createGain();
    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(pitch * 0.8, start);
    oscillator.frequency.exponentialRampToValueAtTime(pitch * 1.35, start + 0.035);
    oscillator.frequency.exponentialRampToValueAtTime(pitch * 0.55, start + duration);
    resonance.type = 'peaking';
    resonance.frequency.value = 1250;
    resonance.Q.value = 0.8;
    resonance.gain.value = 7;
    envelope.gain.setValueAtTime(0.001, start);
    envelope.gain.exponentialRampToValueAtTime(0.42, start + 0.02);
    envelope.gain.exponentialRampToValueAtTime(0.12, start + 0.11);
    envelope.gain.exponentialRampToValueAtTime(0.001, start + duration);
    oscillator.connect(resonance).connect(envelope).connect(master);
    oscillator.start(start);
    oscillator.stop(start + duration);
  };
  bark(0, 230);
  bark(0.31, 205);
}
const sounds={latido:playBark,uivo:()=>tone(350,620,1.4,0,'triangle'),passaros:()=>{for(let i=0;i<5;i++)tone(1500+i*170,2400,.13,i*.19)},batidas:()=>{for(let i=0;i<3;i++)tone(95,45,.13,i*.23,'triangle')},trovao:()=>noise(2.2,180,.8),porta:()=>tone(280,75,.7,0,'sawtooth',.15),gato:()=>tone(700,300,.65,0,'triangle'),sino:()=>{tone(880,870,1);tone(1320,1310,.7,0,'sine',.12)},passos:()=>{for(let i=0;i<4;i++)tone(80,40,.1,i*.3,'triangle')},agua:()=>noise(1.2,2300,.35),vento:()=>noise(2,500,.4),cavalo:()=>{for(let i=0;i<6;i++)tone(100,45,.09,i*.16,'triangle')},risada:()=>{for(let i=0;i<4;i++)tone(440,300,.15,i*.2,'triangle')}};
function stopAmbient(){if(ambientNode){let {n,g}=ambientNode;g.gain.setTargetAtTime(0,ctx.currentTime,.15);n.stop(ctx.currentTime+.8);ambientNode=null;log('Fim: '+ambientName);ambientName=''}}
function ambience(name){if(!$('ambient').checked||ambientName===name)return;stopAmbient();ambientNode=noise(4,name==='chuva'?1700:name==='mar'?650:350,.18,true);ambientName=name;log('Ambiente: '+name)}
const rules=[['latido',/\b(latiu|latiram|latindo|latido)\b/],['uivo',/\b(uivou|uivando|uivo)\b/],['passaros',/\b(cantaram|piaram|piou|chilrearam)\b/],['batidas',/bateu na porta|batidas na porta/],['trovao',/trovejou|trov[aã]o|trovões/],['porta',/porta (rangeu|se abriu|abriu)/],['gato',/miou|miando/],['sino',/sino (tocou|soou)|badaladas/],['passos',/passos|caminhou|correu/],['agua',/mergulhou|espirrou água/],['vento',/vento soprou|ventania/],['cavalo',/galopou|galopando/],['risada',/gargalhou|deu uma risada/]];
function process(text){audio();$('transcript').textContent=text;let count=0;for(let clause of text.toLowerCase().split(/[.!?;,]+|\bmas\b/)){if(/chuva (parou|cessou)|parou de chover|vento parou|saiu do mar/.test(clause)){stopAmbient();continue}if(/\b(não|nunca|nem|imaginou|sonhou|talvez|se pudesse)\b/.test(clause))continue;if(/chuva começou|começou a chover|chovia|chuva caía/.test(clause))ambience('chuva');else if(/ondas do mar|à beira do mar/.test(clause))ambience('mar');else if(/vento soprava/.test(clause))ambience('vento');if(!$('effects').checked)continue;for(let [name,re] of rules){const wolfHowl = name === 'uivo' && /\blobos?\b/.test(clause) && /\b(?:uvou|ivou|i vou|u vou)\b/.test(clause);
      if (!re.test(clause) && !wolfHowl) continue;
      let mode=$('intensity').value;if(mode==='soft'&&['passos','risada','vento'].includes(name))continue;if(Date.now()-(last.get(name)||0)<(mode==='rich'?1800:4500))continue;if(count>=(mode==='rich'?3:1))break;last.set(name,Date.now());sounds[name]();log('Efeito: '+name);count++}}}
$('volume').oninput=()=>{$('v').textContent=$('volume').value+'%';if(master)master.gain.value=+$('volume').value/100*.55};$('ambient').onchange=()=>{if(!$('ambient').checked)stopAmbient()};$('silence').onclick=()=>{stopAmbient();if(master)master.gain.value=0;$('volume').value=0;$('v').textContent='0%'};$('test').onclick=()=>process($('sample').value);
function stop(){active=false;if(rec)rec.stop();stopAmbient();$('start').textContent='🎙 Iniciar leitura';$('status').textContent='Sessão encerrada'}
$('start').onclick=()=>{if(active){stop();return}if(!SR){$('status').textContent='Reconhecimento indisponível. Use Chrome Android ou o teste de texto.';return}audio();rec=new SR();rec.lang='pt-BR';rec.continuous=true;rec.interimResults=true;rec.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++){let r=e.results[i];if(r.isFinal)process(r[0].transcript);else $('transcript').textContent=r[0].transcript}};rec.onerror=e=>{log('Microfone: '+e.error);if(['not-allowed','service-not-allowed','audio-capture','network'].includes(e.error)){active=false;$('start').textContent='🎙 Iniciar leitura';$('status').textContent='Erro: '+e.error;stopAmbient()}};rec.onend=()=>{if(active)try{rec.start()}catch(e){stop()}};try{rec.start();active=true;$('start').textContent='■ Encerrar leitura';$('status').textContent='Escutando…'}catch(e){$('status').textContent=e.message}};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false});$('install').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true}};if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(e=>log('Cache offline indisponível'));
