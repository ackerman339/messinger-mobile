import { httpClient } from '@/src/clients/http-client';

export interface CallIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export async function getIceServers(timeout?: number): Promise<CallIceServer[]> {
  const { data } = await httpClient.get<{ iceServers: CallIceServer[] }>(
    '/turn/credentials',
    { timeout },
  );
  return data.iceServers;
}
