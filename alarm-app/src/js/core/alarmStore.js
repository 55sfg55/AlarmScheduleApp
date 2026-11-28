// alarmStore.js – alarm data, persistence, and state management

const STORAGE_KEY = 'alarmAppData';

export let alarms = [];
export let selectedAlarmId = null;
export let currentPlatform = 'desktop';
export let timeFormat24h = true;

export function setSelectedAlarmId(id) {
  selectedAlarmId = id;
}

export function setCurrentPlatform(platform) {
  currentPlatform = platform;
}

export function setTimeFormat24h(value) {
  timeFormat24h = value;
}

function createDefaults() {
  return [
    {
      id: 'a1',
      label: 'Morning',
      time: '07:00',
      triggerType: 'specific',
      afterEventSource: '',
      afterEventDelay: 5,
      screens: {
        desktop: {
          primary: 'simple-dismiss',
          secondary: '',
          between: ''
        },
        android: {
          primary: 'swipe-dismiss',
          secondary: '',
          between: ''
        }
      },
      soundFileName: 'chime.mp3',
      soundPath: null,
      disableAfterAction: true,
      logMessage: 'Morning alarm dismissed',
      showBetweenScreen: false,
      enabled: true
    },
    {
      id: 'a2',
      label: 'Reminder',
      time: '08:30',
      triggerType: 'specific',
      afterEventSource: '',
      afterEventDelay: 3,
      screens: {
        desktop: {
          primary: 'hold-dismiss',
          secondary: 'simple-dismiss',
          between: ''
        },
        android: {
          primary: 'hold-dismiss',
          secondary: 'swipe-dismiss',
          between: ''
        }
      },
      soundFileName: 'alert.wav',
      soundPath: null,
      disableAfterAction: false,
      logMessage: 'Reminder done',
      showBetweenScreen: false,
      enabled: true
    },
    {
      id: 'a3',
      label: 'Chained after Morning',
      time: '',
      triggerType: 'after-event',
      afterEventSource: 'a1',
      afterEventDelay: 2,
      screens: {
        desktop: {
          primary: 'pattern-dismiss',
          secondary: '',
          between: 'between-message'
        },
        android: {
          primary: 'simple-dismiss',
          secondary: '',
          between: 'between-message'
        }
      },
      soundFileName: 'reminder.mp3',
      soundPath: null,
      disableAfterAction: true,
      logMessage: 'Chained alarm fired',
      showBetweenScreen: true,
      enabled: true
    },
    {
      id: 'b1',
      label: 'Silent Night',
      triggerType: 'blocking',
      blockStartTime: '23:00',
      blockEndTime: '07:00',
      enabled: true
    }
  ];
}

function migrate(alarm) {
  if (!alarm.screens) {
    alarm.screens = {
      desktop: {
        primary: alarm.screenDesktop || 'simple-dismiss',
        secondary: '',
        between: ''
      },
      android: {
        primary: alarm.screenAndroid || 'swipe-dismiss',
        secondary: '',
        between: ''
      }
    };
  }

  if (alarm.showBetweenScreen === undefined) {
    alarm.showBetweenScreen = false;
  }

  if (!alarm.logMessage) {
    alarm.logMessage = '';
  }

  delete alarm.soundDataUrl;
  delete alarm.soundUrl;

  if (alarm.soundPath === undefined) {
    alarm.soundPath = null;
  }

  if (alarm.triggerType === 'blocking') {
    alarm.blockStartTime ||= '23:00';
    alarm.blockEndTime ||= '07:00';
  } else {
    alarm.blockStartTime = '';
    alarm.blockEndTime = '';
  }

  return alarm;
}

export function loadAlarms() {
  const saved = localStorage.getItem(STORAGE_KEY);

  if (saved) {
    try {
      alarms = JSON.parse(saved).map(migrate);
    } catch {
      alarms = createDefaults();
    }
  } else {
    alarms = createDefaults();
  }

  console.debug('[loadAlarms] Loaded', alarms.length, 'alarms');

  saveAlarms();
}

export function saveAlarms() {
  const toSave = alarms.map(alarm => {
    const copy = { ...alarm };
    delete copy.soundUrl;
    return copy;
  });

  localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
}

export function getAlarmById(id) {
  return alarms.find(alarm => alarm.id === id);
}

export function getCurrentScreenId(alarm, slot = 'primary') {
  const screens = alarm.screens?.[currentPlatform] || {};

  return screens[slot] ||
    (slot === 'primary' ? 'simple-dismiss' : '');
}