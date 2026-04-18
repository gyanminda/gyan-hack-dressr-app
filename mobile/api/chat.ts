import { apiClient } from './client';

export type ChatRole = 'user' | 'assistant';

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

export type ChatResponse = {
  reply: string;
};

export async function sendChat(messages: ChatMessage[]): Promise<string> {
  const { data } = await apiClient.post<ChatResponse>('/chat', { messages });
  return data.reply;
}
