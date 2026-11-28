import { alarms, selectedAlarmId, timeFormat24h, getAlarmById, saveAlarms, setSelectedAlarmId } from '../core/alarmStore.js';
import { formatTime } from '../core/utils.js';
import { getAvailableScreenIds } from './screenLoader.js';
import { soundCopyPromises, saveSoundBlob, deleteSoundBlob, deleteCopiedFile, copyFilePathToDisk } from '../services/soundManager.js';

export function saveCurrentAlarm(alarm) {
  alarm.label = document.getElementById('editLabel').value;
  alarm.triggerType = document.getElementById('editTrigger').value;

  if (alarm.triggerType === 'specific') {
    alarm.time = `${document.getElementById('editHour').value.padStart(2, '0')}:${document.getElementById('editMinute').value.padStart(2, '0')}`;
  } else if (alarm.triggerType === 'between') {
    alarm.sourceId = document.getElementById('editBetweenSource').value;
    alarm.targetId = document.getElementById('editBetweenTarget').value;
    alarm.screenId = document.getElementById('editBetweenScreen').value;
  } else {
    alarm.afterEventSource = document.getElementById('editAfterSource').value;
    alarm.afterEventDelay = parseInt(document.getElementById('editAfterDelay').value, 10) || 5;
  }

  if (alarm.triggerType === 'blocking') {
    alarm.blockStartTime = `${document.getElementById('blockStartHour').value.padStart(2, '0')}:${document.getElementById('blockStartMinute').value.padStart(2, '0')}`;
    alarm.blockEndTime = `${document.getElementById('blockEndHour').value.padStart(2, '0')}:${document.getElementById('blockEndMinute').value.padStart(2, '0')}`;
  } else {
    alarm.blockStartTime = '';
    alarm.blockEndTime = '';
  }

  alarm.showBetweenScreen = document.getElementById('editShowBetween').checked;
  alarm.screens.desktop.primary = document.getElementById('deskPrimary').value;
  alarm.screens.desktop.secondary = document.getElementById('deskSecondary').value;
  alarm.screens.desktop.between = document.getElementById('deskBetween').value;
  alarm.screens.android.primary = document.getElementById('andrPrimary').value;
  alarm.screens.android.secondary = document.getElementById('andrSecondary').value;
  alarm.screens.android.between = document.getElementById('andrBetween').value;
  alarm.disableAfterAction = document.getElementById('editDisable').checked;
  alarm.enabled = document.getElementById('editEnabled').checked;
  alarm.logMessage = document.getElementById('editLogMsg').value;
  saveAlarms();
}

export async function renderEditor(options) {
  const {
    editorPanel,
    soundFileInput,
    renderAlarmList,
    updatePreview,
    rescheduleAllAlarms,
    triggerAlarm
  } = options;

  const alarm = getAlarmById(selectedAlarmId);
  if (!alarm) {
    editorPanel.innerHTML = '<p style="color:var(--text2)">Select an alarm to edit.</p>';
    return;
  }

  const screenIds = await getAvailableScreenIds();
  screenIds.sort();
  const optionsHtml = screenIds.map(id => `<option value="${id}">${id}</option>`).join('');
  const emptyOption = '<option value="">None</option>';
  const desk = alarm.screens.desktop;
  const andr = alarm.screens.android;
  const eventSources = alarms
    .filter(a => a.id !== alarm.id)
    .map(a => `<option value="${a.id}">Alarm: ${a.label || a.time}</option>`)
    .join('') + alarms
      .map(a => `<option value="button-click:${a.id}">Button click on: ${a.label || a.time}</option>`)
      .join('');

  const [h, m] = (alarm.time || '07:00').split(':').map(Number);
  const hours24 = Array.from({ length: 24 }, (_, i) => i);
  const minutes = Array.from({ length: 60 }, (_, i) => i);
  const timeHelperText = !timeFormat24h && alarm.time
    ? `<div class="time-helper">12h equivalent: ${formatTime(alarm.time, false)}</div>`
    : '';

  const betweenSourceOptions = alarms
    .filter(a => a.id !== alarm.id)
    .map(a => `<option value="${a.id}" ${alarm.sourceId === a.id ? 'selected' : ''}>${a.label || a.time || a.id}</option>`)
    .join('') || '<option value="">-- no other alarms --</option>';
  const betweenTargetOptions = alarms
    .filter(a => a.id !== alarm.id)
    .map(a => `<option value="${a.id}" ${alarm.targetId === a.id ? 'selected' : ''}>${a.label || a.time || a.id}</option>`)
    .join('') || '<option value="">-- no other alarms --</option>';
  const betweenScreenOptions = screenIds
    .map(id => `<option value="${id}" ${alarm.screenId === id ? 'selected' : ''}>${id}</option>`)
    .join('');

  editorPanel.innerHTML = `
    <div class="section-title">Basic</div>
    <div class="form-row">
      <div class="form-group"><label>Label</label><input id="editLabel" value="${alarm.label || ''}"></div>
      <div class="form-group"><label>Trigger</label><select id="editTrigger">
        <option value="specific" ${alarm.triggerType === 'specific' ? 'selected' : ''}>Specific Time</option>
        <option value="after-event" ${alarm.triggerType === 'after-event' ? 'selected' : ''}>After Event</option>
        <option value="between" ${alarm.triggerType === 'between' ? 'selected' : ''}>Between</option>
        <option value="blocking" ${alarm.triggerType === 'blocking' ? 'selected' : ''}>Blocking (Silent Hours)</option>
      </select></div>
    </div>

    <div id="specificGroup" ${alarm.triggerType === 'between' || alarm.triggerType === 'after-event' ? 'style="display:none"' : ''}>
      <div class="form-group">
        <label style="display:${alarm.triggerType === 'blocking' ? 'none' : 'block'}">Time (24h)</label>
        <div style="display:${alarm.triggerType === 'blocking' ? 'none' : 'flex'};gap:8px;align-items:center">
          <select id="editHour" style="width:80px">${hours24.map(i => `<option value="${i}" ${i === h ? 'selected' : ''}>${String(i).padStart(2, '0')}</option>`).join('')}</select>
          <span>:</span>
          <select id="editMinute" style="width:80px">${minutes.map(i => `<option value="${i}" ${i === m ? 'selected' : ''}>${String(i).padStart(2, '0')}</option>`).join('')}</select>
        </div>
        ${timeHelperText}
      </div>
    </div>

    <div id="afterGroup" ${alarm.triggerType === 'after-event' ? '' : 'style="display:none"'}>
      <div class="form-group"><label>Source Event</label><select id="editAfterSource"><option value="">-- select --</option>${eventSources}</select></div>
      <div class="form-group"><label>Delay (min)</label><input type="number" id="editAfterDelay" value="${alarm.afterEventDelay || 5}" min="0" max="120"></div>
    </div>

    <div id="blockingGroup" ${alarm.triggerType === 'blocking' ? '' : 'style="display:none"'}>
      ${renderBlockingTimeGroup('Start', 'blockStart', alarm.blockStartTime, '23:00')}
      ${renderBlockingTimeGroup('End', 'blockEnd', alarm.blockEndTime, '07:00')}
    </div>

    <div id="betweenGroup" ${alarm.triggerType === 'between' ? '' : 'style="display:none"'}>
      <div class="form-group"><label>Source Alarm</label><select id="editBetweenSource"><option value="">-- select --</option>${betweenSourceOptions}</select></div>
      <div class="form-group"><label>Target Alarm</label><select id="editBetweenTarget"><option value="">-- select --</option>${betweenTargetOptions}</select></div>
      <div class="form-group"><label>Screen</label><select id="editBetweenScreen">${betweenScreenOptions}</select></div>
    </div>

    <div class="checkbox-group"><input type="checkbox" id="editShowBetween" ${alarm.showBetweenScreen ? 'checked' : ''}><label>Show "between" screen</label></div>
    <div class="section-title">Desktop Screens</div>
    ${renderScreenGroups('desk', desk, optionsHtml, emptyOption)}
    <div class="section-title">Mobile Screens</div>
    ${renderScreenGroups('andr', andr, optionsHtml, emptyOption)}

    <div class="section-title">Sound & Behaviour</div>
    <div class="form-row">
      <div class="form-group">
        <label style="display:${alarm.triggerType === 'blocking' ? 'none' : 'block'}">Sound file</label>
        <div style="display:${alarm.triggerType === 'blocking' ? 'none' : 'flex'};gap:4px">
          <span id="soundNameDisplay" class="sound-name-display">${alarm.soundFileName || 'none'}</span>
          <button class="btn btn-outline" id="browseSoundBtn" title="Browse for audio">Browse</button>
        </div>
      </div>
      <div class="form-group"><label>Log message</label><input type="text" id="editLogMsg" value="${alarm.logMessage || ''}"></div>
    </div>
    <div class="checkbox-group"><input type="checkbox" id="editDisable" ${alarm.disableAfterAction ? 'checked' : ''}><label>Disable after action</label></div>
    <div class="checkbox-group"><input type="checkbox" id="editEnabled" ${alarm.enabled ? 'checked' : ''}><label>Enabled</label></div>
    <div class="btn-row">
      <button class="btn btn-primary" id="saveBtn">Save</button>
      <button class="btn btn-test" id="testBtn">Test</button>
      <button class="btn btn-danger" id="deleteBtn">Delete</button>
    </div>`;

  document.getElementById('editAfterSource').value = alarm.afterEventSource || '';
  setupTriggerVisibility();
  setupEditorActions(alarm, {
    soundFileInput,
    renderAlarmList,
    updatePreview,
    rescheduleAllAlarms,
    triggerAlarm
  });
}

function renderBlockingTimeGroup(label, idPrefix, value, fallback) {
  const time = value || fallback;
  const [hour, minute] = time.split(':').map(Number);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const minutes = Array.from({ length: 60 }, (_, i) => i);
  return `<div class="form-group"><label>${label} time</label><div style="display:flex;gap:8px;align-items:center">
    <select id="${idPrefix}Hour" style="width:80px">${hours.map(i => `<option value="${i}" ${i === hour ? 'selected' : ''}>${String(i).padStart(2, '0')}</option>`).join('')}</select>
    <span>:</span>
    <select id="${idPrefix}Minute" style="width:80px">${minutes.map(i => `<option value="${i}" ${i === minute ? 'selected' : ''}>${String(i).padStart(2, '0')}</option>`).join('')}</select>
  </div></div>`;
}

function renderScreenGroups(prefix, screens, optionsHtml, emptyOption) {
  const select = (name, value) => `<select id="${prefix}${name}">${name === 'Primary' ? '' : emptyOption}${optionsHtml.replace(`value="${value}"`, `value="${value}" selected`)}</select>`;
  return `<div class="form-row">
    <div class="form-group"><label>Primary</label>${select('Primary', screens.primary)}</div>
    <div class="form-group"><label>Secondary</label>${select('Secondary', screens.secondary)}</div>
    <div class="form-group"><label>Between</label>${select('Between', screens.between)}</div>
  </div>`;
}

function setupTriggerVisibility() {
  document.getElementById('editTrigger').addEventListener('change', function () {
    document.getElementById('specificGroup').style.display = this.value === 'specific' ? '' : 'none';
    document.getElementById('afterGroup').style.display = this.value === 'after-event' ? '' : 'none';
    document.getElementById('betweenGroup').style.display = this.value === 'between' ? '' : 'none';
    document.getElementById('blockingGroup').style.display = this.value === 'blocking' ? '' : 'none';
  });
}

function setupEditorActions(alarm, callbacks) {
  document.getElementById('browseSoundBtn').addEventListener('click', async () => {
    try {
      let filePath = null;
      if (window.__TAURI__.dialog?.open) {
        const selected = await window.__TAURI__.dialog.open({
          multiple: false,
          filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac'] }]
        });
        filePath = Array.isArray(selected) ? selected[0] : selected;
      }
      if (!filePath) return callbacks.soundFileInput.click();

      if (alarm.soundPath) {
        await deleteCopiedFile(alarm);
        await deleteSoundBlob(alarm.id).catch(() => {});
      }

      const fileName = filePath.split(/[\\/]/).pop();
      alarm.soundFileName = fileName;
      alarm.soundUrl = null;
      document.getElementById('soundNameDisplay').textContent = alarm.soundFileName;
      const promise = copyFilePathToDisk(alarm.id, filePath, fileName)
        .then(dest => {
          if (dest) {
            alarm.soundPath = dest;
            saveAlarms();
          }
          return dest;
        })
        .finally(() => { delete soundCopyPromises[alarm.id]; });
      soundCopyPromises[alarm.id] = promise;
    } catch (error) {
      console.warn('Dialog error, falling back to file input', error);
      callbacks.soundFileInput.click();
    }
  });

  document.getElementById('saveBtn').addEventListener('click', () => {
    saveCurrentAlarm(alarm);
    callbacks.renderAlarmList();
    callbacks.updatePreview();
    callbacks.rescheduleAllAlarms();
  });

  document.getElementById('testBtn').addEventListener('click', async () => {
    saveCurrentAlarm(alarm);
    callbacks.rescheduleAllAlarms();
    await callbacks.triggerAlarm(alarm.id);
  });

  document.getElementById('deleteBtn').addEventListener('click', () => {
    if (!confirm('Delete this alarm?')) return;
    const index = alarms.findIndex(a => a.id === alarm.id);
    if (index === -1) return;
    deleteSoundBlob(alarm.id).catch(() => {});
    if (alarm.soundFileName) deleteCopiedFile(alarm).catch(() => {});
    alarms.splice(index, 1);
    saveAlarms();
    callbacks.rescheduleAllAlarms();
    callbacks.renderAlarmList();
    if (alarms.length) {
      setSelectedAlarmId(alarms[0].id);
      callbacks.updatePreview();
    } else {
      setSelectedAlarmId(null);
      callbacks.updatePreview();
    }
  });
}
