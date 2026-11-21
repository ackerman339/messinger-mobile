import { httpClient } from '@/src/clients/http-client';

import type { Conversation, Message } from '@/src/types/conversation';
import type {
  ApiResponse,
  Pagination,
  PaginationParams,
} from '@/src/types/service-response';

export interface CreateGroupDto {
  name: string;
  members: string[]; // user UUIDs
}

export interface LeaveGroupDto {
  conversationId: string;
}

export interface TransferOwnershipDto {
  conversationId: string;
  newOwnerId: string;
}

export interface RemoveMemberDto {
  conversationId: string;
  targetUserId: string;
}

export interface DeleteConversationDto {
  conversationId: string;
}

export interface DeleteMessagesDto {
  conversationId: string;
  messagesIds: string[];
}

export interface ResetUnreadMessagesDto {
  conversationId: string;
}

export interface RequestUserConnectionDto {
  senderName: string;
  targetUserId: string;
  conversationId: string;
}

export const conversationService = {
  getBootstrap: async (params: PaginationParams, signal?: AbortSignal) => {
    const response = await httpClient.get<
      ApiResponse<Pagination<Conversation>>
    >('/conversation-list', { params, signal, timeout: 8000 });
    return response.data.result;
  },

  getMessages: async (
    conversationId: string,
    params: PaginationParams,
  ) => {
    const response = await httpClient.get<
      ApiResponse<Pagination<Message>>
    >('/conversation/messages', { params: { ...params, conversationId } });

    const result = response.data.result;
    // The API returns newest first; the chat displays each page oldest first.
    return { ...result, page: [...result.page].reverse() };
  },

  deleteMessages: async (data: DeleteMessagesDto) => {
    await httpClient.delete('/conversation/delete-messages', { data });
  },

  requestUserConnection: async (data: RequestUserConnectionDto) => {
    await httpClient.post('/push/request-user-connection', data);
  },

  emptyMessages: async (data: DeleteConversationDto) => {
    await httpClient.patch('/conversation/empty-messages', data);
  },

  resetUnreadMessagesCount: async (data: ResetUnreadMessagesDto) => {
    await httpClient.patch(
      '/conversation/reset-unread-messages-count',
      data,
    );
  },

  // TODO: type responses
  createGroup: async (data: CreateGroupDto) => {
    const response = await httpClient.post<
      ApiResponse<Pick<Conversation, 'id' | 'name'>>
    >('/conversation/create-group', data);
    return response.data.result;
  },

  leaveGroup: (data: LeaveGroupDto) =>
    httpClient.post('/conversation/leave-group', data),

  transferOwnership: (data: TransferOwnershipDto) =>
    httpClient.post('/conversation/transfer-ownership', data),

  removeGroupMember: (data: RemoveMemberDto) =>
    httpClient.post('/conversation/remove-group-member', data),

  deleteGroup: (data: DeleteConversationDto) =>
    httpClient.delete('/conversation/delete-group', { data }),

  deletePrivateConversation: (data: DeleteConversationDto) =>
    httpClient.delete('/conversation/delete-private', { data }),
};
