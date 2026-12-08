
import api from "./axios";

export const messageApi = {
  // POST /messages
  async createMessage({ conversationId, content, type = "text" }) {
    const res = await api.post("/messages", {
      conversation_id: conversationId,
      type,
      content,
    });

    return res.data?.data ?? res.data;
  },

  // GET /messages/:conversationId/messages
  async getMessages(conversationId, limit = 50) {
    const res = await api.get(
      `/messages/${conversationId}/messages`,
      {
        params: { limit },
      }
    );

    return res.data?.data ?? res.data ?? [];
  },

  deleteMessage(messageId) {
  return api.delete(`/messages/${messageId}`).then((res) => res.data);
},
};
