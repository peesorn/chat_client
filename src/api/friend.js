import api from "./axios";

const unwrap = (res) => res.data?.data ?? res.data ?? [];

export const friendApi = {
  // ค้นหาผู้ใช้ (รองรับทั้ง username และ email ตาม Route ของ Go)
  async searchUsers(query) {
    const isEmail = query.includes("@");
    const url = isEmail ? "/users/email/search" : "/users/name/search";
    const params = isEmail ? { email: query } : { username: query };

    try {
      const res = await api.get(url, { params });
      const data = res.data?.data ?? res.data;
      if (!data) return [];
      return Array.isArray(data) ? data : [data];
    } catch (err) {
      if (err.response?.status === 404) return [];
      throw err;
    }
  },

  // ดึงข้อมูลผู้ใช้จาก ID (ใช้ GET /users/:id ที่มีอยู่แล้ว)
  async getUserById(userId) {
    const res = await api.get(`/users/${userId}`);
    return res.data?.data ?? res.data;
  },

  // POST /friends/requests
  async sendRequest(receiverId) {
    const res = await api.post("/friends/requests", {
      receiver_id: receiverId,
    });
    return res.data;
  },

  // GET /friends/requests/received (คำขอที่ได้รับ)
  async getIncomingRequests() {
    const res = await api.get("/friends/requests/received");
    return unwrap(res);
  },

  // GET /friends/requests/sent (คำขอที่เราส่งไป)
  async getOutgoingRequests() {
    const res = await api.get("/friends/requests/sent");
    return unwrap(res);
  },

  // PUT /friends/requests/accept
  async acceptRequest(senderId) {
    const res = await api.put("/friends/requests/accept", {
      sender_id: senderId,
    });
    return res.data;
  },

  // GET /friends (รายชื่อเพื่อนทั้งหมด)
  async getFriends() {
    const res = await api.get("/friends");
    return unwrap(res);
  },

  // DELETE /friends
  async deleteFriendship(friendId) {
    const res = await api.delete("/friends", {
      data: { friend_id: friendId },
    });
    return res.data;
  },

  // POST /friends/block
  async blockUser(blockedId) {
    const res = await api.post("/friends/block", {
      blocked_id: blockedId,
    });
    return res.data;
  },

  // --- เส้นเผื่อไว้สำหรับปุ่มปฏิเสธ/ยกเลิกในอนาคต ---
  async rejectRequest(requestId) {
    const res = await api.put("/friends/requests/reject", {
      request_id: requestId,
    });
    return res.data;
  },

  async cancelRequest(receiverId) {
    const res = await api.delete(`/friends/requests/${receiverId}`);
    return res.data;
  },
};
