const el = id => document.getElementById(id);
let history = [], listening = false, busy = false, poll = null;
const hosted = !['localhost', '127.0.0.1', '::1', '[::1]'].includes(location.hostname);
const demoNotesKey = 'timmy.hosted.notes.v1';

// The hosted demo never calls the desktop API or requests hardware permissions.
function demoReply(message) {
  const text = message.trim();
  const lower = text.toLowerCase().replace(/[?.!]+$/, '');
  if (['help', 'commands', 'what can you do'].includes(lower))
    return 'Browser demo commands: time, date, system status, note <your text>, show notes. Install Timmy locally for desktop control, camera, microphone and AI modes.';
  if (['time', 'what time is it', 'current time'].includes(lower))
    return 'It is ' + new Date().toLocaleTimeString([], {hour:'numeric', minute:'2-digit'}) + '.';
  if (['date', "today's date", 'what is the date', "what is today's date"].includes(lower))
    return 'Today is ' + new Date().toLocaleDateString([], {weekday:'long', day:'numeric', month:'long', year:'numeric'}) + '.';
  if (['system status', 'system info'].includes(lower))
    return 'Hosted browser demo is active. Desktop OS information is available only from the local Timmy application.';
  if (lower.startsWith('note ') || lower.startsWith('save note ') || ['note', 'save note'].includes(lower)) {
    const value = text.replace(/^(?:save note|note)(?:\s+|$)/i, '').trim();
    if (!value) return 'Please provide a note.';
    try {
      const notes = JSON.parse(localStorage.getItem(demoNotesKey) || '[]');
      notes.push(value);
      localStorage.setItem(demoNotesKey, JSON.stringify(notes));
      return 'Note saved in this browser. It is not sent to a server.';
    } catch { return 'Browser storage is unavailable; the note could not be saved.'; }
  }
  if (['show notes', 'list notes'].includes(lower)) {
    try {
      const notes = JSON.parse(localStorage.getItem(demoNotesKey) || '[]');
      return notes.map((n, i) => (i + 1) + '. ' + n).join('\n') || 'No saved notes yet.';
    } catch { return 'Browser storage is unavailable.'; }
  }
  return 'This is the browser demo. Try "help" for supported commands, or run the local Timmy application for the complete assistant.';
}

function notice(text) { el('notice').textContent = text; }
function bubble(role, text) {
  const box = document.createElement('div'); box.className = 'bubble ' + role;
  const label = document.createElement('div'); label.className = 'who';
  label.textContent = role === 'user' ? 'YOU' : 'TIMMY';
  const body = document.createElement('div'); body.textContent = text;
  box.append(label, body); el('messages').append(box);
  el('messages').scrollTop = el('messages').scrollHeight;
}
async function api(path, data) {
  const response = await fetch(path, data === undefined ? {} : {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
  });
  if (!response.ok) throw Error('Request failed (' + response.status + ')');
  return response.json();
}
function speak(text) {
  if (!el('speak').checked || !('speechSynthesis' in window)) return;
  const voice = speechSynthesis.getVoices().find(v => v.localService && v.lang.startsWith('en'));
  if (!voice) { notice('No local English speech voice is available on this device.'); return; }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text); utterance.voice = voice;
  speechSynthesis.speak(utterance);
}
async function send(text) {
  text = text.trim(); if (!text || busy) return;
  busy = true; notice('Thinking…'); bubble('user', text);
  const prior = history.slice(-12);
  try {
    const result = hosted
      ? {reply: demoReply(text)}
      : await api('/api/chat', {message:text, history:prior, mode:el('mode').value});
    bubble('assistant', result.reply);
    history.push({role:'user',content:text},{role:'assistant',content:result.reply});
    history = history.slice(-24); notice(''); speak(result.reply);
  } catch (err) { notice(err.message); }
  finally { busy = false; }
}
el('chat').onsubmit = e => { e.preventDefault(); const text = el('input').value; if (busy) return; el('input').value = ''; send(text); };
el('input').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); el('chat').requestSubmit(); } });
el('clear').onclick = () => {
  if (busy) return;
  history = []; el('messages').replaceChildren(); bubble('assistant','Conversation cleared.');
};
el('workspace').onclick = () => el('input').focus();
el('notes').onclick = () => send('show notes');
el('commands').onclick = () => send('commands');
function voiceUI(active) {
  listening = active;
  el('talk').textContent = active ? '■  Stop listening' : '●  Start listening';
  document.querySelector('.hero').classList.toggle('listening', active);
}
async function checkVoice() {
  try {
    const s = await api('/api/voice/status');
    if (s.state === 'done') {
      clearInterval(poll); voiceUI(false);
      if (s.error) notice(s.error);
      else if (s.result) { notice(''); await send(s.result); }
      else notice('No speech detected.');
    } else notice(s.state === 'listening' ? 'Listening locally. Click Stop when finished.' : 'Loading local voice model…');
  } catch (err) { clearInterval(poll); voiceUI(false); notice(err.message); }
}
el('talk').onclick = async () => {
  if (listening) {
    try { await api('/api/voice/stop', {}); el('talk').disabled = true; }
    catch (err) { notice(err.message); }
    finally { setTimeout(() => { el('talk').disabled = false; }, 1000); }
    return;
  }
  if (busy) return;
  try {
    await api('/api/voice/start', {}); voiceUI(true);
    clearInterval(poll); poll = setInterval(checkVoice, 700); checkVoice();
  } catch (err) { notice(err.message); }
};
async function capture(kind) {
  if (busy) return;
  if (el('mode').value === 'offline') { notice('Select Local AI or Online AI for image analysis.'); return; }
  let stream;
  try {
    const media = navigator.mediaDevices;
    if (!media) throw Error('Media capture is unavailable in this browser.');
    stream = kind === 'screen' ? await media.getDisplayMedia({video:true}) : await media.getUserMedia({video:true});
    const video = document.createElement('video'); video.srcObject = stream; video.muted = true;
    await video.play();
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
    stream.getTracks().forEach(t => t.stop()); stream = null;
    const image = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
    const prompt = el('input').value.trim() || 'Describe what you see and highlight anything useful.';
    const mode = el('mode').value;
    if (mode === 'online' && !confirm('Send this captured image to the online AI provider?')) return;
    busy = true; bubble('user', (kind === 'screen' ? 'Screen' : 'Camera') + ' snapshot: ' + prompt);
    notice('Analyzing snapshot…');
    const result = await api('/api/vision', {image,prompt,mode});
    bubble('assistant', result.reply); notice(''); speak(result.reply);
  } catch (err) { notice(err.message || 'Capture failed.'); }
  finally { if (stream) stream.getTracks().forEach(t => t.stop()); busy = false; }
}
el('screen').onclick = () => capture('screen');
el('camera').onclick = () => capture('camera');
function clock() { el('clock').textContent = new Date().toLocaleString([], {weekday:'short',hour:'2-digit',minute:'2-digit'}); }
clock(); setInterval(clock, 30000);
if (hosted) {
  document.querySelector('.connection').textContent = 'Hosted browser demo';
  document.querySelector('.rail-bottom p').textContent = 'Full desktop and AI features run in your local installation.';
  document.querySelector('.hero-copy p').textContent = 'Try basic commands and browser-local notes. Install Timmy for voice, desktop actions, and local or online AI.';
  el('messages').replaceChildren();
  bubble('assistant', 'Hi, I’m Timmy. This hosted demo supports time, date, system status and local notes. Type "help" for commands.');
  el('talk').disabled = true;
  el('talk').textContent = 'Voice available locally';
  el('screen').disabled = true;
  el('camera').disabled = true;
  el('mode').querySelector('option[value="offline"]').textContent = 'Browser demo commands';
  for (const option of el('mode').querySelectorAll('option:not([value="offline"])')) option.disabled = true;
  const local = document.createElement('a');
  local.href = 'https://github.com/akverma834001/TIMMY#start';
  local.textContent = 'Local setup instructions';
  local.target = '_blank';
  local.rel = 'noopener noreferrer';
  local.className = 'local-setup-link';
  document.querySelector('.rail-bottom').append(local);
}

