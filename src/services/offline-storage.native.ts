import { Directory, File, Paths } from 'expo-file-system';

const directory = new Directory(
  Paths.document,
  'offline-v1',
  encodeURIComponent(process.env.EXPO_PUBLIC_API_URL ?? 'default')
);
const fileFor = (key: string, suffix: string) =>
  new File(directory, encodeURIComponent(key) + suffix);

export const offlineStorage = {
  read<T>(key: string): T | undefined {
    for (const suffix of ['.json', '.next']) {
      try {
        const file = fileFor(key, suffix);
        if (file.exists) return JSON.parse(file.textSync()) as T;
      } catch {
        // Try the staged copy if the main file is unreadable.
      }
    }
    return undefined;
  },

  write(key: string, value: unknown) {
    try {
      directory.create({ intermediates: true, idempotent: true });
      const next = fileFor(key, '.next');
      const file = fileFor(key, '.json');
      next.create({ overwrite: true });
      next.write(JSON.stringify(value));
      if (file.exists) file.delete();
      next.move(file);
    } catch {
      // A successful staged write can still be recovered when the main file is absent.
    }
  },

  remove(key: string) {
    for (const suffix of ['.json', '.next']) {
      try {
        const file = fileFor(key, suffix);
        if (file.exists) file.delete();
      } catch {
        // Storage can be unavailable.
      }
    }
  },
};
