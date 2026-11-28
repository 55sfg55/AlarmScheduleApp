// Sound playback, persistence, and IndexedDB fallback

export const soundCopyPromises = {};

let currentAudio = null;
let fallbackOscillator = null;
let fallbackAudioCtx = null;
let audioContextUnlocked = localStorage.getItem('audioUnlocked') === '1';

export function waitForUserGestureToUnlockAudio() {
  if (audioContextUnlocked) return;
  const handler = async () => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      await ctx.resume();
      await ctx.close();
      localStorage.setItem('audioUnlocked', '1');
      audioContextUnlocked = true;
    } catch (error) {
      console.warn('[audio] unlock attempt failed', error);
    }
  };
  document.addEventListener('click', handler, { once: true });
}

function openSoundDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('AlarmAppSounds', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('sounds');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveSoundBlob(alarmId, file) {
  try {
    const db = await openSoundDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('sounds', 'readwrite');
      transaction.objectStore('sounds').put(file, alarmId);
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    });
  } catch (error) {
    console.warn('saveSoundBlob failed', error);
  }
}

export async function loadSoundBlob(alarmId) {
  try {
    const db = await openSoundDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('sounds', 'readonly');
      const request = transaction.objectStore('sounds').get(alarmId);
      request.onsuccess = () => { db.close(); resolve(request.result); };
      request.onerror = () => { db.close(); reject(request.error); };
    });
  } catch (error) {
    console.warn('loadSoundBlob failed', error);
    return null;
  }
}

export async function deleteSoundBlob(alarmId) {
  try {
    const db = await openSoundDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('sounds', 'readwrite');
      transaction.objectStore('sounds').delete(alarmId);
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    });
  } catch (error) {
    console.warn('deleteSoundBlob failed', error);
  }
}

export function sanitizeFileName(name) {
  return (name || '').toString().split(/[/\\]/).pop()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || `sound_${Date.now()}`;
}

export async function persistFileToDisk(alarmId, file, fileName) {
  try {
    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const data = Array.from(rawBytes);
    const fname = sanitizeFileName(fileName || file.name || `sound_${Date.now()}`);
    return await window.__TAURI__.core.invoke('save_sound_file', { alarmId, fileName: fname, data });
  } catch (error) {
    console.error('Failed to persist sound file:', error);
    return null;
  }
}

export async function copyFilePathToDisk(alarmId, sourcePath, fileName) {
  const fname = sanitizeFileName(fileName || sourcePath.split(/[\\/]/).pop() || `sound_${Date.now()}`);
  try {
    return await window.__TAURI__.core.invoke('copy_file_to_app_dir', {
      alarmId,
      sourcePath,
      destName: fname
    });
  } catch (error) {
    console.error('Failed to copy sound file:', error);
    return null;
  }
}

export async function deleteCopiedFile(alarm) {
  if (!alarm?.soundPath) return;
  try {
    await window.__TAURI__.core.invoke('delete_sound_file', { path: alarm.soundPath });
  } catch (_) {}
}

export function getCurrentAudio() {
  return currentAudio;
}

export function stopAlarmSound() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.currentTime = 0;
    currentAudio = null;
  }
  if (fallbackOscillator) {
    try { fallbackOscillator.stop(); } catch (_) {}
    fallbackOscillator = null;
  }
  if (fallbackAudioCtx) {
    fallbackAudioCtx.close();
    fallbackAudioCtx = null;
  }
}

export function playFallbackBeep() {
  try {
    fallbackAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = fallbackAudioCtx.createOscillator();
    oscillator.type = 'square';
    oscillator.frequency.setValueAtTime(800, fallbackAudioCtx.currentTime);
    oscillator.connect(fallbackAudioCtx.destination);
    oscillator.start();
    oscillator.stop(fallbackAudioCtx.currentTime + 1);
    fallbackOscillator = oscillator;
  } catch (error) {
    console.warn('Beep failed', error);
  }
}

export async function playAlarmSound(alarm) {
  stopAlarmSound();
  if (!alarm.soundPath) {
    playFallbackBeep();
    return;
  }

  try {
    const exists = await window.__TAURI__.core.invoke('file_exists', { path: alarm.soundPath });
    if (!exists) {
      playFallbackBeep();
      return;
    }
  } catch (_) {}

  const audio = new Audio(window.__TAURI__.core.convertFileSrc(alarm.soundPath));
  audio.loop = true;
  try {
    await audio.play();
    currentAudio = audio;
  } catch (error) {
    console.error('Alarm playback failed:', error);
    playFallbackBeep();
  }
}

export async function ensureAlarmSoundPersistent(alarm, saveAlarms) {
  if (!alarm) return null;
  if (soundCopyPromises[alarm.id]) await soundCopyPromises[alarm.id];

  if (alarm.soundPath) {
    try {
      if (await window.__TAURI__.core.invoke('file_exists', { path: alarm.soundPath })) {
        return alarm.soundPath;
      }
    } catch (_) {}
  }

  const blob = await loadSoundBlob(alarm.id);
  if (blob) {
    const dest = await persistFileToDisk(alarm.id, blob, alarm.soundFileName || 'recovered');
    if (dest) {
      alarm.soundPath = dest;
      saveAlarms();
      return dest;
    }
  }
  return null;
}
