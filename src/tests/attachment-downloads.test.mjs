import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import ts from 'typescript';

const require = createRequire(import.meta.url);

function loadComponent(path, dependencies, extraSource = '') {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source + extraSource, {
    fileName: path,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', outputText)(
    (name) => dependencies[name] ?? (name === 'react/jsx-runtime' ? require(name) : {}),
    module,
    module.exports,
  );
  return module.exports;
}

const attachment = {
  id: 'attachment-id',
  fileName: 'informe.pdf',
  contentType: 'application/pdf',
};

test('MessageAttachment excludes recorded voice notes from phone downloads', () => {
  const AudioAttachment = () => null;
  const MessageAttachmentDownload = () => null;
  const { MessageAttachment } = loadComponent(
    '../components/messages-list.tsx',
    {
      tamagui: { YStack: 'YStack' },
      '@/src/components/attachments/audio-attachment': { AudioAttachment },
      '@/src/components/attachments/message-attachment-download': { MessageAttachmentDownload },
    },
    '\nexport { MessageAttachment };',
  );
  const render = (file, isVoiceMessage = false) =>
    MessageAttachment({ attachment: file, isVoiceMessage }).props.children;

  assert.equal(render(attachment)[1].type, MessageAttachmentDownload);

  const audio = { ...attachment, fileName: 'entrevista.m4a', contentType: 'audio/mp4' };
  assert.equal(render(audio)[0].type, AudioAttachment);
  assert.equal(render(audio)[1].type, MessageAttachmentDownload);
  assert.equal(render(audio, true)[1], false);

  const recording = { ...audio, fileName: 'voice-01a1f221-2bc8-75e3-80ba-6e72ef4595c4.m4a' };
  assert.equal(render(recording)[0].type, AudioAttachment);
  assert.equal(render(recording)[0].props.isVoiceNote, true);
  assert.equal(render(recording)[1], false);
});

test('pressing Descargar exports the local file and waits for the phone save to finish', async () => {
  const events = [];
  const states = ['idle', null];
  const pending = { current: false };
  let stateIndex = 0;
  let finishSave;
  const { MessageAttachmentDownload } = loadComponent(
    '../components/attachments/message-attachment-download.tsx',
    {
      'lucide-react-native': { Download: 'Download' },
      react: {
        useRef: () => pending,
        useState: () => {
          const index = stateIndex++;
          return [states[index], (value) => { states[index] = value; }];
        },
      },
      'react-native': { ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable' },
      tamagui: { Text: 'Text', XStack: 'XStack', YStack: 'YStack' },
      '@/src/contexts/attachment-context': {
        useAttachmentContext: () => ({
          downloadAttachment: async (...args) => {
            events.push(args);
            return 'file:///cache/attachment-id.pdf';
          },
        }),
      },
      '@/src/services/attachment-downloads': {
        saveAttachmentToPhone: (...args) => {
          events.push(args);
          return new Promise((resolve) => { finishSave = resolve; });
        },
      },
    },
  );
  const button = MessageAttachmentDownload({ attachment }).props.children[0];
  assert.deepEqual(events, []);
  button.props.onPress({ stopPropagation() {} });
  button.props.onPress({ stopPropagation() {} });
  await setImmediate();

  assert.deepEqual(events, [
    ['attachment-id', 'informe.pdf'],
    ['file:///cache/attachment-id.pdf', 'informe.pdf', 'application/pdf'],
  ]);
  assert.equal(states[0], 'saving');

  finishSave(true);
  await setImmediate();
  assert.equal(states[0], 'saved');
});

function audioDownloadFixture({ existing = false, failTransfer = false, failRecovery = false } = {}) {
  const events = [];
  const files = new Map();
  const server = encodeURIComponent(process.env.EXPO_PUBLIC_API_URL ?? 'default');
  const path = `documents/attachment-store/${server}/account-alice/id.m4a`;
  const savedAt = Date.now();
  const dates = new Map();
  if (existing) {
    files.set(path, [0]);
    dates.set(path, savedAt);
  }

  class Directory {
    constructor(root, ...children) {
      this.uri = [root.uri ?? root, ...children].join('/');
    }
    get exists() {
      return [...files.keys()].some((path) => path.startsWith(this.uri + '/'));
    }
    create() {}
    list() {
      return [...files.keys()].filter((path) => path.startsWith(this.uri + '/'))
        .map((path) => new File(path));
    }
    delete() {
      for (const file of this.list()) file.delete();
    }
  }

  class File {
    constructor(directory, name) {
      this.uri = name ? `${directory.uri}/${name}` : directory;
      this.name = this.uri.split('/').at(-1);
      this.parentDirectory = new Directory(this.uri.replace(/\/[^/]+$/, ''));
    }
    get exists() {
      return files.has(this.uri);
    }
    get modificationTime() {
      return dates.get(this.uri);
    }
    get size() {
      return files.get(this.uri)?.length;
    }
    static async downloadFileAsync(url, destination) {
      events.push(url);
      files.set(destination.uri, []);
      if (failTransfer) throw new Error('R2 transfer failed');
      files.set(destination.uri, [1]);
      dates.set(destination.uri, Date.now());
      return destination;
    }
    create() {
      files.set(this.uri, []);
    }
    write(bytes) {
      files.set(this.uri, [...bytes]);
      dates.set(this.uri, Date.now());
    }
    move(target) {
      assert.equal(target.exists, false);
      files.set(target.uri, files.get(this.uri));
      dates.set(target.uri, dates.get(this.uri));
      this.delete();
    }
    delete() {
      files.delete(this.uri);
      dates.delete(this.uri);
    }
  }

  const filesystem = { Directory, File, Paths: { cache: 'cache', document: 'documents' } };
  const storage = loadComponent('../services/attachment-storage.ts', {
    'expo-file-system': filesystem,
    'react-native': { Platform: { OS: 'android' } },
  });
  const { AttachmentProvider } = loadComponent('../providers/attachment-provider.tsx', {
    'expo-file-system': filesystem,
    '@/src/services/attachment-storage': storage,
    '@/src/contexts/user-context': { useUserContext: () => ({ user: { id: 'alice' } }) },
    react: {
      useCallback: (callback) => callback,
      useEffect() {},
    },
    '@/src/contexts/attachment-context': { AttachmentContext: { Provider: 'Provider' } },
    '@/src/services/files': {
      fileService: {
        downloadFile: async () => ({ url: 'signed-r2' }),
        downloadAudioBytes: async () => {
          events.push('audio-bytes');
          if (failRecovery) throw new Error('API transfer failed');
          return Uint8Array.from([2, 3]).buffer;
        },
      },
    },
  });
  const context = AttachmentProvider({}).props.value;
  const download = (audioFallback) => context.downloadAttachment('id', 'note.m4a', {
    audioFallback,
  });
  return { download, events, files, dates, path, storage };
}

test('an R2 download failure saves the complete API response for offline playback', async () => {
  const { download, events, files, path } = audioDownloadFixture({ failTransfer: true });
  const [first, second] = await Promise.all([download('on-error'), download('on-error')]);
  assert.equal(first, path);
  assert.equal(second, path);
  assert.deepEqual(events, ['signed-r2', 'audio-bytes']);
  assert.deepEqual([...files], [[path, [2, 3]]]);
  assert.equal(await download('on-error'), path);
  assert.deepEqual(events, ['signed-r2', 'audio-bytes']);
});

test('native recovery replaces a broken cached copy only after receiving new data', async () => {
  const recovered = audioDownloadFixture({ existing: true });
  assert.equal(await recovered.download('always'), recovered.path);
  assert.deepEqual(recovered.events, ['audio-bytes']);
  assert.deepEqual([...recovered.files], [[recovered.path, [2, 3]]]);

  const failed = audioDownloadFixture({ existing: true, failRecovery: true });
  await assert.rejects(failed.download('always'), /API transfer failed/);
  assert.deepEqual([...failed.files], [[failed.path, [0]]]);
});

test('expiration deletes the app copy and keeps the exported file', async () => {
  const { download, events, files, dates, path, storage } = audioDownloadFixture({ existing: true });
  const exported = 'downloads/Descargas Pulse/note.m4a';
  files.set(exported, [0]);
  dates.set(path, Date.now() - 72 * 60 * 60 * 1000);

  assert.equal(storage.readLocalAttachment('alice', 'id', 'note.m4a'), undefined);
  storage.removeExpiredAttachments('alice');
  assert.equal(files.has(path), false);
  assert.deepEqual(files.get(exported), [0]);

  assert.equal(await download(), path);
  assert.deepEqual(events, ['signed-r2']);
  assert.equal(storage.readLocalAttachment('bob', 'id', 'note.m4a'), undefined);
  storage.clearAttachmentAccount('alice');
  assert.deepEqual([...files], [[exported, [0]]]);
});
