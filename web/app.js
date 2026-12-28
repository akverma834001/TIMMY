const el = id => document.getElementById(id);
let history = [], listening = false, busy = false, poll = null;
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
    const result = await api('/api/chat', {message:text, history:prior, mode:el('mode').value});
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
