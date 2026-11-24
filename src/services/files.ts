import { httpClient } from '@/src/clients/http-client';
import type { ApiResponse } from '@/src/types/service-response';
import { File } from 'expo-file-system';
import { FileSystemUploadType, uploadAsync } from 'expo-file-system/legacy';
import type {
  DownloadDto,
  FileAttachment,
  LocalFile,
  PresignedUrl,
  UploadDto,
} from '../types/file';

type UploadResponse = {
  presignedUrls: PresignedUrl[];
  pendingUploads: FileAttachment[];
};

type DownloadResponse = {
  url: string;
};

export const fileService = {
  // R2 related service
  uploadFile: async (file: LocalFile, url: string) => {
    const localFile = new File(file.uri);

    if (!localFile.exists) {
      throw new Error(`Local file does not exist: ${file.uri}`);
    }

    const headers = { 'Content-Type': file.type };
    const response = localFile.uri.startsWith('file:')
      ? await uploadAsync(url, localFile.uri, {
          httpMethod: 'PUT',
          uploadType: FileSystemUploadType.BINARY_CONTENT,
          headers,
        })
      : await fetch(url, { method: 'PUT', headers, body: await localFile.arrayBuffer() });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`R2 upload failed: ${response.status}`);
    }
  },

  processUpload: async (data: UploadDto) => {
    const response = await httpClient.post<ApiResponse<UploadResponse>>('/upload', data);

    return response.data.result;
  },

  prepareForward: async (attachmentIds: string[]) => {
    const { data } = await httpClient.post<ApiResponse<FileAttachment[]>>('/attachments/forward', {
      attachmentIds,
    });
    return data.result;
  },

  downloadAudioBytes: async (attachmentId: string, signal?: AbortSignal) => {
    const response = await httpClient.get<ArrayBuffer>('/download', {
      params: { attachmentId, format: 'audio-bytes' },
      responseType: 'arraybuffer',
      signal,
    });
    return response.data;
  },

  downloadFile: async (params: DownloadDto, signal?: AbortSignal) => {
    const response = await httpClient.get<ApiResponse<DownloadResponse>>('/download', { params, signal });

    return response.data.result;
  },
};
