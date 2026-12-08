import api from './axios'

export const conversationApi = {
  // GET /conversations -> ดึงรายการห้องแชตทั้งหมดของฉัน
  async getMyConversations() {
    const res = await api.get('/conversations')
    return res.data?.data ?? res.data ?? []
  },

  // POST /conversations -> CreateOrGetDirect
 async createOrGetDirect(targetUserId) {
    const res = await api.post("/conversations", {
      target_user_id: targetUserId,
    });

    return res.data?.data ?? res.data;
  },
}