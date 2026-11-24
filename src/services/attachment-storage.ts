import { requireOptionalNativeModule } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const lifetime = 72 * 60 * 60 * 1000;
const sessions = new Map<string, AbortController>();
let iosRoot: string | undefined;

function accountDirectory(root: Directory | string, accountId: string) {
  const server = encodeURIComponent(process.env.EXPO_PUBLIC_API_URL ?? 'default');
  return new Directory(root, 'attachment-store', server, `account-${encodeURIComponent(accountId)}`);
}

function accountDirectories(accountId: string) {
  if (Platform.OS !== 'ios') return [accountDirectory(Paths.document, accountId)];
  if (iosRoot === undefined) {
    const module = requireOptionalNativeModule<{ attachmentDirectory?: () => string }>('PulseDownloads');
    iosRoot = module?.attachmentDirectory?.() ?? '';
  }
  const temporary = accountDirectory(Paths.cache, accountId);
  return iosRoot ? [accountDirectory(iosRoot, accountId), temporary] : [temporary];
}

export function attachmentSession(accountId: string) {
  let session = sessions.get(accountId);
  if (!session) {
    session = new AbortController();
    sessions.set(accountId, session);
  }
  return session.signal;
}

function attachmentName(attachmentId: string, fileName: string) {
  const extension = fileName.match(/\.([a-z\d]{1,16})$/i)?.[1].toLowerCase();
  return `${attachmentId}${extension ? `.${extension}` : ''}`;
}

export function attachmentFile(accountId: string, attachmentId: string, fileName: string) {
  if (!/^[a-z\d-]+$/i.test(attachmentId)) throw new Error('El adjunto no tiene un identificador válido.');
  return new File(accountDirectories(accountId)[0], attachmentName(attachmentId, fileName));
}

function legacyDirectories() {
  return [new Directory(Paths.cache, 'attachments'), new Directory(Paths.document, 'attachments')];
}

function isExpired(file: File, now: number) {
  const savedAt = file.modificationTime ?? file.creationTime;
  return !savedAt || savedAt + lifetime <= now;
}

export function readLocalAttachment(accountId: string, attachmentId: string, fileName: string) {
  const file = attachmentFile(accountId, attachmentId, fileName);
  const now = Date.now();
  if (file.exists) return !isExpired(file, now) && file.size ? file.uri : undefined;
  const previous = new File(file.parentDirectory, `previous-${file.name}`);
  if (previous.exists && !isExpired(previous, now) && previous.size) return previous.uri;

  // Keep recently downloaded files from earlier versions available to their chats.
  const olderDirectories = [...accountDirectories(accountId).slice(1), ...legacyDirectories()];
  for (const directory of olderDirectories) {
    const legacy = new File(directory, file.name);
    if (legacy.exists && !isExpired(legacy, now) && legacy.size) return legacy.uri;
  }
  return undefined;
}

export function removeExpiredAttachments(accountId: string) {
  const now = Date.now();
  for (const directory of [...accountDirectories(accountId), ...legacyDirectories()]) {
    if (!directory.exists) continue;
    for (const file of directory.list()) {
      if (file instanceof File && isExpired(file, now)) file.delete();
    }
  }
}

export function clearAttachmentAccount(accountId: string) {
  sessions.get(accountId)?.abort();
  sessions.delete(accountId);
  try {
    for (const directory of accountDirectories(accountId)) {
      if (directory.exists) directory.delete();
    }
  } catch {
    // The account directory stays inaccessible from other accounts.
  }
}
