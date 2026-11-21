import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(
  new URL('../components/attachments/audio-attachment.tsx', import.meta.url),
  'utf8'
);
const { outputText } = ts.transpileModule(source + '\nexport { AudioProgress, DownloadedAudio };', {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
    target: ts.ScriptTarget.ES2023,
  },
});

function fixture({ seek = async () => {}, recover, fail = false } = {}) {
  const listeners = new Set();
  const timers = new Set();
  const states = [];
  const refs = [];
  let cleanup;
  let stateIndex = 0;
  let refIndex = 0;
  let stopped = 0;
  const actions = [];
  function update(status = {}) {
    for (const listener of listeners) listener({ ...player.currentStatus, ...status });
  }
  const player = {
    playing: false,
    loop: true,
    duration: 12.375,
    currentTime: 0,
    uri: 'file:///note.m4a',
    get currentStatus() {
      return {
        playing: this.playing,
        didJustFinish: false,
        duration: this.duration,
        currentTime: this.currentTime,
        playbackState: 'ready',
      };
    },
    addListener(event, listener) {
      assert.equal(event, 'playbackStatusUpdate');
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    play() {
      actions.push('play');
      if (fail && this.uri === 'file:///note.m4a') {
        if (fail === 'status') update({ playbackState: 'failed' });
        return;
      }
      this.playing = true;
      update();
    },
    pause() {
      this.playing = false;
      actions.push('pause');
      update();
    },
    async seekTo(seconds) {
      actions.push(['seek', seconds]);
      await seek();
      this.currentTime = seconds;
    },
    replace(uri) {
      actions.push(['replace', uri]);
      this.uri = uri;
      this.currentTime = 0;
      update();
    },
  };
  const dependencies = {
    'expo-audio': { useAudioPlayer: () => player },
    'lucide-react-native': { Pause: 'Pause', Play: 'Play' },
    'react-native': { Pressable: 'Pressable', StyleSheet: { create: (styles) => styles }, View: 'View' },
    tamagui: { XStack: 'XStack', YStack: 'YStack', Text: 'Text' },
    react: {
      useState(initial) {
        const index = stateIndex++;
        if (!(index in states)) states[index] = initial;
        return [states[index], (next) => {
          states[index] = typeof next === 'function' ? next(states[index]) : next;
        }];
      },
      useRef: (initial) => refs[refIndex++] ??= { current: initial },
      useEffect(effect) {
        if (!cleanup) cleanup = effect();
      },
    },
    '@/src/contexts/attachment-context': {},
  };
  const module = { exports: {} };
  new Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', outputText)(
    (name) => dependencies[name] ?? require(name),
    module,
    module.exports,
    (callback) => {
      timers.add(callback);
      return callback;
    },
    (callback) => timers.delete(callback),
  );
  function render() {
    stateIndex = 0;
    refIndex = 0;
    return module.exports.DownloadedAudio({
      uri: 'file:///note.m4a',
      recoverSource: recover ?? (async () => {
        actions.push('recover');
        return 'file:///recovered.m4a';
      }),
    });
  }
  function button() {
    return render().props.children.find((node) => node.type === 'Pressable');
  }
  render();
  return {
    actions,
    player,
    button,
    press: () => button().props.onPress({ stopPropagation: () => stopped++ }),
    stopped: () => stopped,
    unmount: () => cleanup(),
    progress: () => render().props.children.find((node) => node.type === module.exports.AudioProgress),
    expire: () => [...timers].forEach((callback) => callback()),
    finish() {
      player.playing = false;
      player.currentTime = player.duration - 0.03;
      update({ didJustFinish: true });
      update();
    },
  };
}

test('completed audio stays stopped until Play is pressed again', async () => {
  const audio = fixture();
  assert.equal(audio.player.loop, false);
  assert.equal(audio.progress().props.duration, 12.375);
  await audio.press();
  audio.finish();
  assert.notEqual(audio.button().props.disabled, true);
  assert.equal(audio.button().props.accessibilityLabel, 'Reproducir audio');
  assert.equal(audio.progress().props.currentTime, 12.375);
  assert.deepEqual(audio.actions, ['play']);

  await audio.press();
  audio.finish();
  await audio.press();
  assert.deepEqual(audio.actions, ['play', ['seek', 0], 'play', ['seek', 0], 'play']);
  assert.equal(audio.stopped(), 3);
});

test('pausing before the end resumes at the same position', async () => {
  const audio = fixture();
  await audio.press();
  audio.player.currentTime = 4;
  await audio.press();
  await audio.press();
  assert.deepEqual(audio.actions, ['play', 'pause', 'play']);
  assert.equal(audio.player.currentTime, 4);
});

test('replay waits for the rewind, ignores duplicate taps, and stops on unmount', async () => {
  let done;
  const audio = fixture({
    seek: () =>
      new Promise((resolve) => {
        done = resolve;
      }),
  });
  audio.player.currentTime = audio.player.duration;
  const replay = audio.press();
  await audio.press();
  assert.deepEqual(audio.actions, [['seek', 0]]);
  done();
  await replay;
  assert.deepEqual(audio.actions, [['seek', 0], 'play']);

  audio.finish();
  const nextReplay = audio.press();
  audio.unmount();
  done();
  await nextReplay;
  assert.deepEqual(audio.actions, [['seek', 0], 'play', ['seek', 0]]);
});

test('seeking from the progress control keeps playback stopped when paused', async () => {
  const audio = fixture();
  await audio.progress().props.onSeek(7.25);
  assert.deepEqual(audio.actions, [['seek', 7.25]]);
  assert.equal(audio.progress().props.currentTime, 7.25);
  assert.equal(audio.button().props.accessibilityLabel, 'Reproducir audio');
});

test('the first Play retries from a fresh copy after a native decoder failure', async () => {
  const audio = fixture({ fail: 'status' });
  await audio.press();
  assert.deepEqual(audio.actions, ['play', 'pause', 'recover', ['replace', 'file:///recovered.m4a'], 'play']);
  assert.equal(audio.button().props.accessibilityLabel, 'Pausar audio');
});

test('a silent native startup failure also retries with the recovery copy', async () => {
  const audio = fixture({ fail: 'silent' });
  const playback = audio.press();
  assert.equal(audio.button().props.disabled, true);
  audio.expire();
  await playback;
  assert.equal(audio.button().props.accessibilityLabel, 'Pausar audio');
  assert.equal(audio.actions.filter((action) => action === 'recover').length, 1);
});

test('leaving the message during recovery never starts playback in the old player', async () => {
  let finish;
  const audio = fixture({
    fail: 'status',
    recover: () => new Promise((resolve) => { finish = resolve; }),
  });
  const playback = audio.press();
  await Promise.resolve();
  audio.unmount();
  finish('file:///recovered.m4a');
  await playback;
  assert.deepEqual(audio.actions, ['play', 'pause']);
});
