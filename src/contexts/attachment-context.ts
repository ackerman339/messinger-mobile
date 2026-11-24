import { createContext, useContext } from 'react';

export type AttachmentDownloadOptions = {
  audioFallback?: 'on-error' | 'always';
};

type AttachmentContextValue = {
  downloadAttachment: (
    attachmentId: string,
    fileName: string,
    options?: AttachmentDownloadOptions,
  ) => Promise<string>;
  getLocalUri: (attachmentId: string, fileName: string) => string | undefined;
};

export const AttachmentContext = createContext<AttachmentContextValue | null>(null);

export function useAttachmentContext() {
  const context = useContext(AttachmentContext);

  if (!context) {
    throw new Error('useAttachmentContext must be used within an AttachmentProvider');
  }

  return context;
}
