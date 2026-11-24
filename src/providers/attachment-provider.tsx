import { File } from 'expo-file-system';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';

import { AttachmentContext } from '@/src/contexts/attachment-context';
import { useUserContext } from '@/src/contexts/user-context';
import { attachmentFile, attachmentSession, readLocalAttachment, removeExpiredAttachments } from '@/src/services/attachment-storage';
import { fileService } from '@/src/services/files';

import type { AttachmentDownloadOptions } from '@/src/contexts/attachment-context';
import type { ReactNode } from 'react';

type PendingDownload = { promise: Promise<string>; forceAudioFallback: boolean };

const transfers = new Map<AbortSignal, Map<string, PendingDownload>>();
const transferSlots: (() => void)[] = [];
const maxTransfers = 3;
let activeTransfers = 0;
let transferId = 0;

function ensureSession(session: AbortSignal) {
  if (session.aborted) throw new Error('La sesión del adjunto terminó.');
}

async function transferAttachment(
  accountId: string,
  attachmentId: string,
  fileName: string,
  audioFallback: AttachmentDownloadOptions['audioFallback'],
  session: AbortSignal,
) {
  if (activeTransfers >= maxTransfers) {
    await new Promise<void>((resolve) => transferSlots.push(resolve));
  } else {
    activeTransfers++;
  }

  try {
    ensureSession(session);
    const file = attachmentFile(accountId, attachmentId, fileName);
    const directory = file.parentDirectory;
    directory.create({ idempotent: true, intermediates: true });
    const partial = new File(directory, `${file.name}.${++transferId}.part`);
    try {
      async function downloadAudio() {
        const bytes = await fileService.downloadAudioBytes(attachmentId, session);
        if (!bytes.byteLength) throw new Error('El archivo de audio está vacío.');
        ensureSession(session);
        partial.create({ overwrite: true });
        partial.write(new Uint8Array(bytes));
      }

      if (audioFallback === 'always') {
        await downloadAudio();
      } else {
        try {
          const { url } = await fileService.downloadFile({ attachmentId }, session);
          ensureSession(session);
          await File.downloadFileAsync(url, partial, { idempotent: true });
          if (!partial.size) throw new Error('El archivo está vacío.');
        } catch (error) {
          if (!audioFallback || session.aborted) throw error;
          await downloadAudio();
        }
      }

      ensureSession(session);
      const backup = new File(directory, `previous-${file.name}`);
      if (file.exists) {
        if (backup.exists) backup.delete();
        new File(file.uri).move(backup);
      }
      try {
        partial.move(file);
      } catch (error) {
        if (backup.exists && !file.exists) backup.move(file);
        throw error;
      }
      if (backup.exists) backup.delete();
      return file.uri;
    } finally {
      if (partial.exists && partial.uri !== file.uri) partial.delete();
    }
  } finally {
    const next = transferSlots.shift();
    if (next) next();
    else activeTransfers--;
  }
}

export function AttachmentProvider({ children }: { children: ReactNode }) {
  const { user } = useUserContext();
  const accountId = user?.id;

  useEffect(() => {
    if (!accountId) return;
    const userId = accountId;
    function cleanAttachments() {
      try {
        removeExpiredAttachments(userId);
      } catch {
        // Cleanup can retry the next time the app comes to the foreground.
      }
    }

    cleanAttachments();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') cleanAttachments();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') cleanAttachments();
    }, 60 * 60 * 1000);
    return () => {
      subscription.remove();
      clearInterval(interval);
    };
  }, [accountId]);

  const getLocalUri = useCallback((attachmentId: string, fileName: string) => {
    if (!accountId) return undefined;
    try {
      return readLocalAttachment(accountId, attachmentId, fileName);
    } catch {
      return undefined;
    }
  }, [accountId]);

  const downloadAttachment = useCallback(async (
    attachmentId: string,
    fileName: string,
    { audioFallback }: AttachmentDownloadOptions = {},
  ) => {
    if (!accountId) throw new Error('Inicia sesión para abrir el adjunto.');
    const forceAudioFallback = audioFallback === 'always';
    if (!forceAudioFallback) {
      const uri = getLocalUri(attachmentId, fileName);
      if (uri) return uri;
    }

    const session = attachmentSession(accountId);
    let pending = transfers.get(session);
    if (!pending) {
      pending = new Map();
      transfers.set(session, pending);
    }
    const inProgress = pending.get(attachmentId);
    if (inProgress) {
      if (!forceAudioFallback || inProgress.forceAudioFallback) return inProgress.promise;
      await inProgress.promise.catch(() => {});
      ensureSession(session);
      pending = transfers.get(session) ?? new Map();
      transfers.set(session, pending);
      const recovery = pending.get(attachmentId);
      if (recovery) return recovery.promise;
    }

    const requests = pending;
    const promise = transferAttachment(accountId, attachmentId, fileName, audioFallback, session).finally(() => {
      requests.delete(attachmentId);
      if (!requests.size) transfers.delete(session);
    });
    requests.set(attachmentId, { promise, forceAudioFallback });
    return promise;
  }, [accountId, getLocalUri]);

  return (
    <AttachmentContext.Provider value={{ downloadAttachment, getLocalUri }}>
      {children}
    </AttachmentContext.Provider>
  );
}
