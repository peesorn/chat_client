<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { messageApi } from "../api/message";
import { alertConfirm, alertToast } from "../utils/alert";

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const conversationId = computed(() => route.query.conversationId || "");

const myUserId = computed(() => {
  const u = authStore.user?.data || authStore.user;
  return u?.id || u?._id || "";
});

const messages = ref([]);
const loading = ref(false);
const errorMsg = ref("");
const messagesContainer = ref(null);

const newMessage = ref("");
const sending = ref(false);
const failedAvatars = ref(new Set());

// --- Menu & Delete State ---
const openMenuId = ref(null);
const deletingId = ref(null);

// --- WebSocket State ---
const socket = ref(null);
const wsConnected = ref(false);

const getApiBaseUrl = () => {
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, "");
  }
  return window.location.origin;
};

const getWsBaseUrl = () => {
  if (import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL.replace(/\/+$/, "");
  }
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, "").replace(
      /^http/i,
      "ws"
    );
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}`;
};

const goBackToList = () => {
  router.push({ name: "chat" });
};

const getMessageId = (msg) => String(msg?.id || msg?._id || "");

const toggleMenu = (msgId) => {
  openMenuId.value = openMenuId.value === msgId ? null : msgId;
};

const closeMenu = () => {
  openMenuId.value = null;
};

const markMessageDeletedLocally = (msgId) => {
  const target = messages.value.find((m) => getMessageId(m) === String(msgId));
  if (target) {
    target.is_deleted = true;
    target.content = "";
  }
};

const disconnectWS = () => {
  if (socket.value) {
    socket.value.onclose = null;
    socket.value.onerror = null;
    socket.value.close();
    socket.value = null;
  }
  wsConnected.value = false;
};

const connectWS = (convId) => {
  disconnectWS();

  if (!convId || !authStore.accessToken) return;

  const token = encodeURIComponent(authStore.accessToken);
  const ws = new WebSocket(`${getWsBaseUrl()}/ws/${convId}?token=${token}`);

  ws.onopen = () => {
    wsConnected.value = true;
  };

  ws.onmessage = async (event) => {
    try {
      const payload = JSON.parse(event.data);

      // รับข้อความใหม่
      if (payload.event === "new_message" && payload.data) {
        const incoming = payload.data;

        if (
          incoming.conversation_id &&
          incoming.conversation_id !== conversationId.value
        ) {
          return;
        }

        const incomingId = getMessageId(incoming);
        const exists = messages.value.some(
          (m) => getMessageId(m) === incomingId
        );

        if (!exists) {
          messages.value.push(incoming);
          await scrollToBottom();
        }
      }

      // รับอีเวนต์ลบข้อความแบบเรียลไทม์
      if (
        (payload.event === "message_deleted" ||
          payload.event === "delete_message") &&
        payload.data
      ) {
        const deletedId =
          payload.data.id || payload.data.message_id || payload.data._id;
        if (deletedId) {
          markMessageDeletedLocally(deletedId);
        }
      }
    } catch (err) {
      console.error("WS parse error:", err);
    }
  };

  ws.onerror = (err) => {
    console.error("WS error:", err);
  };

  ws.onclose = () => {
    wsConnected.value = false;
  };

  socket.value = ws;
};

// --- Helpers ---
const markAvatarFailed = (key) => {
  failedAvatars.value = new Set([...failedAvatars.value, key]);
};

const scrollToBottom = async () => {
  await nextTick();
  if (messagesContainer.value) {
    messagesContainer.value.scrollTop = messagesContainer.value.scrollHeight;
  }
};

const getInitial = (name) => {
  return name?.trim()?.charAt(0)?.toUpperCase() || "?";
};

const getAvatarUrl = (avatar) => {
  if (!avatar) return "";
  if (avatar.startsWith("http://") || avatar.startsWith("https://")) {
    return avatar;
  }
  return `${getApiBaseUrl()}/${avatar.replace(/^\/+/, "")}`;
};

const getSenderName = (msg) => {
  return msg.sender?.display_name || msg.sender?.username || "Unknown";
};

const getSenderId = (msg) => {
  return msg.sender_id || msg.sender?.id || msg.sender?._id || "";
};

const isMine = (msg) => {
  if (!myUserId.value) return false;
  return String(getSenderId(msg)).trim() === String(myUserId.value).trim();
};

const otherUser = computed(() => {
  const message = messages.value.find((msg) => !isMine(msg) && msg.sender);
  return message?.sender || null;
});

const conversationName = computed(() => {
  return (
    otherUser.value?.display_name || otherUser.value?.username || "ห้องสนทนา"
  );
});

const conversationAvatar = computed(() => {
  return otherUser.value?.avatar || "";
});

const formatTime = (dateStr) => {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
  });
};

// --- REST API ---
const loadMessages = async (convId) => {
  if (!convId) {
    messages.value = [];
    return;
  }

  loading.value = true;
  errorMsg.value = "";

  try {
    const list = await messageApi.getMessages(convId, 50);
    if (convId !== conversationId.value) return;

    messages.value = Array.isArray(list) ? list : [];
    failedAvatars.value = new Set();
    await scrollToBottom();
  } catch (err) {
    errorMsg.value =
      err.response?.data?.message ||
      err.response?.data?.error ||
      "โหลดข้อความไม่สำเร็จ";
    messages.value = [];
  } finally {
    loading.value = false;
  }
};

const handleSendMessage = async () => {
  const text = newMessage.value.trim();
  if (!text || !conversationId.value || sending.value) return;

  sending.value = true;
  errorMsg.value = "";

  try {
    await messageApi.createMessage({
      conversationId: conversationId.value,
      senderId: myUserId.value,
      content: text,
      type: "text",
    });

    newMessage.value = "";

    if (!socket.value || socket.value.readyState !== WebSocket.OPEN) {
      await loadMessages(conversationId.value);
    }
  } catch (err) {
    errorMsg.value =
      err.response?.data?.error ||
      err.response?.data?.message ||
      "ส่งข้อความไม่สำเร็จ";
  } finally {
    sending.value = false;
  }
};

// --- Edit (เตรียมไว้ทำต่อ) ---
const handleEditClick = () => {
  closeMenu();
  alertToast.info?.("ฟีเจอร์แก้ไขข้อความกำลังพัฒนา") ??
    alertToast.success("ฟีเจอร์แก้ไขข้อความกำลังพัฒนา");
};

// --- Delete Message ---
const handleDeleteMessage = async (msg) => {
  const msgId = getMessageId(msg);
  closeMenu();
  if (!msgId || deletingId.value) return;

  const ok = await alertConfirm(
    "ลบข้อความนี้?",
    "ข้อความที่ลบแล้วจะไม่สามารถกู้คืนได้"
  );
  if (!ok) return;

  deletingId.value = msgId;
  try {
    await messageApi.deleteMessage(msgId);
    markMessageDeletedLocally(msgId);
    alertToast.success("ลบข้อความแล้ว");
  } catch (err) {
    const errText =
      err.response?.data?.error ||
      err.response?.data?.message ||
      "ลบข้อความไม่สำเร็จ";
    alertToast.error(errText);
  } finally {
    deletingId.value = null;
  }
};

watch(
  [conversationId, () => authStore.accessToken],
  async ([newId, newToken]) => {
    closeMenu();
    if (!newId) {
      messages.value = [];
      disconnectWS();
      return;
    }

    if (!newToken) return;

    await loadMessages(newId);
    connectWS(newId);
  },
  { immediate: true }
);

onMounted(() => {
  document.addEventListener("click", closeMenu);
});

onUnmounted(() => {
  document.removeEventListener("click", closeMenu);
  disconnectWS();
});
</script>

<template>
  <!-- No conversation selected -->
  <div
    v-if="!conversationId"
    class="flex-grow-1 d-flex flex-column align-items-center justify-content-center text-body-secondary p-4 text-center"
  >
    <i class="bi bi-chat-dots fs-1 mb-2 opacity-50"></i>
    <div>เลือกห้องสนทนาจากด้านซ้ายเพื่อเริ่มแชต</div>
  </div>

  <!-- Chat selected -->
  <div
    v-else
    class="chat-container flex-grow-1 d-flex flex-column h-100 min-h-0"
  >
    <!-- Header -->
    <div
      class="chat-header px-2 px-md-3 border-bottom d-flex align-items-center justify-content-between gap-2 flex-shrink-0"
    >
      <div class="d-flex align-items-center gap-2 min-w-0">
        <!-- ปุ่มย้อนกลับเฉพาะมือถือ -->
        <button
          type="button"
          class="btn btn-link text-body p-1 d-md-none flex-shrink-0"
          aria-label="กลับไปรายการสนทนา"
          @click="goBackToList"
        >
          <i class="bi bi-chevron-left fs-4"></i>
        </button>

        <div class="chat-avatar header-avatar flex-shrink-0">
          <img
            v-if="conversationAvatar && !failedAvatars.has('header')"
            :src="getAvatarUrl(conversationAvatar)"
            :alt="conversationName"
            @error="markAvatarFailed('header')"
          />

          <div v-else class="avatar-fallback">
            {{ getInitial(conversationName) }}
          </div>
        </div>

        <div class="fw-semibold text-truncate">
          {{ conversationName }}
        </div>
      </div>

      <button
        class="btn btn-link btn-sm text-body-secondary p-2 flex-shrink-0"
        title="โหลดข้อความใหม่"
        :disabled="loading"
        @click="loadMessages(conversationId)"
      >
        <i class="bi bi-arrow-clockwise fs-5"></i>
      </button>
    </div>

    <!-- Message Area -->
    <div
      ref="messagesContainer"
      class="chat-messages flex-grow-1 overflow-auto p-2 p-md-3 d-flex flex-column gap-2"
    >
      <!-- Loading -->
      <div v-if="loading" class="text-center py-4 text-body-secondary">
        <div
          class="spinner-border spinner-border-sm text-primary"
          role="status"
        ></div>
        <div class="small mt-2">กำลังโหลดข้อความ...</div>
      </div>

      <!-- Error -->
      <div v-else-if="errorMsg" class="alert alert-danger py-2 small">
        {{ errorMsg }}
      </div>

      <!-- Empty -->
      <div
        v-else-if="messages.length === 0"
        class="empty-chat d-flex flex-column align-items-center justify-content-center flex-grow-1 text-body-secondary text-center"
      >
        <i class="bi bi-chat-square-text fs-1 mb-3 opacity-50"></i>
        <div class="fw-semibold">ยังไม่มีข้อความ</div>
        <small>เริ่มต้นบทสนทนาด้วยการส่งข้อความแรก</small>
      </div>

      <!-- Messages -->
      <template v-else>
        <div
          v-for="msg in messages"
          :key="getMessageId(msg)"
          class="chat-message"
          :class="isMine(msg) ? 'chat-mine' : 'chat-other'"
        >
          <!-- Avatar -->
          <div class="chat-avatar">
            <img
              v-if="
                msg.sender?.avatar &&
                !failedAvatars.has(getMessageId(msg))
              "
              :src="getAvatarUrl(msg.sender.avatar)"
              :alt="getSenderName(msg)"
              @error="markAvatarFailed(getMessageId(msg))"
            />

            <div v-else class="avatar-fallback">
              {{ getInitial(getSenderName(msg)) }}
            </div>
          </div>

          <!-- Message Content -->
          <div class="chat-content">
            <div v-if="!isMine(msg)" class="chat-sender-name">
              {{ getSenderName(msg) }}
            </div>

            <!-- แถวฟองข้อความ + ปุ่ม 3 จุด -->
            <div class="bubble-row">
              <!-- ปุ่ม 3 จุด (แสดงเฉพาะข้อความของตัวเองที่ยังไม่ถูกลบ) -->
              <div
                v-if="isMine(msg) && !msg.is_deleted"
                class="msg-menu-wrapper"
                @click.stop
              >
                <button
                  type="button"
                  class="btn btn-link msg-more-btn"
                  title="ตัวเลือกข้อความ"
                  aria-label="ตัวเลือกข้อความ"
                  :disabled="deletingId === getMessageId(msg)"
                  @click="toggleMenu(getMessageId(msg))"
                >
                  <span
                    v-if="deletingId === getMessageId(msg)"
                    class="spinner-border spinner-border-sm"
                  ></span>
                  <i v-else class="bi bi-three-dots-vertical"></i>
                </button>

                <!-- Dropdown Menu -->
                <div
                  v-if="openMenuId === getMessageId(msg)"
                  class="msg-dropdown shadow-sm border rounded-3 bg-body"
                >
                  <button
                    type="button"
                    class="msg-dropdown-item"
                    @click="handleEditClick(msg)"
                  >
                    <i class="bi bi-pencil-square me-2"></i>แก้ไข
                  </button>
                  <button
                    type="button"
                    class="msg-dropdown-item text-danger"
                    @click="handleDeleteMessage(msg)"
                  >
                    <i class="bi bi-trash3 me-2"></i>ลบ
                  </button>
                </div>
              </div>

              <!-- Bubble -->
              <div
                class="chat-bubble"
                :class="
                  msg.is_deleted
                    ? 'bubble-deleted'
                    : isMine(msg)
                      ? 'bubble-mine'
                      : 'bubble-other'
                "
              >
                {{ msg.is_deleted ? "ข้อความนี้ถูกลบแล้ว" : msg.content }}
              </div>
            </div>

            <!-- Time -->
            <div class="chat-meta">
              <span v-if="msg.edited_at" class="me-1">(แก้ไขแล้ว)</span>
              {{ formatTime(msg.created_at) }}
            </div>
          </div>
        </div>
      </template>
    </div>

    <!-- Input Area -->
    <form
      @submit.prevent="handleSendMessage"
      class="chat-input-area border-top d-flex align-items-center gap-2 flex-shrink-0"
    >
      <input
        v-model="newMessage"
        type="text"
        class="form-control chat-input"
        placeholder="พิมพ์ข้อความ..."
        :disabled="sending"
        autocomplete="off"
        enterkeyhint="send"
      />

      <button
        type="submit"
        class="btn btn-primary chat-send-btn flex-shrink-0"
        :disabled="sending || !newMessage.trim()"
      >
        <span v-if="sending" class="spinner-border spinner-border-sm"></span>
        <i v-else class="bi bi-send-fill"></i>
      </button>
    </form>
  </div>
</template>

<style scoped>
/* Main Container */
.chat-container {
  background: transparent;
  min-height: 0;
  width: 100%;
}

/* Header */
.chat-header {
  height: 60px;
  background: transparent;
}

/* Message Area */
.chat-messages {
  background: transparent;
  min-height: 0;
  width: 100%;
  scroll-behavior: smooth;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}

/* Empty Chat */
.empty-chat {
  min-height: 250px;
}

/* Message Layout */
.chat-message {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  max-width: 82%;
  width: fit-content;
  margin-bottom: 8px;
}

/* Friend: Left */
.chat-other {
  align-self: flex-start;
  margin-right: auto;
  flex-direction: row;
}

/* Me: Right */
.chat-mine {
  align-self: flex-end;
  margin-left: auto;
  flex-direction: row-reverse;
}

/* Avatar */
.chat-avatar {
  width: 36px;
  height: 36px;
  min-width: 36px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--bs-secondary-bg);
  display: flex;
  align-items: center;
  justify-content: center;
}

.header-avatar {
  width: 38px;
  height: 38px;
  min-width: 38px;
}

.chat-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #64748b;
  color: white;
  font-size: 16px;
  font-weight: 600;
  text-transform: uppercase;
}

/* Message Content */
.chat-content {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-width: 100%;
}

.chat-mine .chat-content {
  align-items: flex-end;
}

.chat-other .chat-content {
  align-items: flex-start;
}

.chat-sender-name {
  font-size: 12px;
  color: var(--bs-secondary-color);
  margin: 0 8px 4px;
}

/* Bubble Row + 3-Dot Menu */
.bubble-row {
  display: flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
}

.msg-menu-wrapper {
  position: relative;
  flex-shrink: 0;
}

.msg-more-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 50%;
  color: var(--bs-secondary-color);
  display: flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  opacity: 0.7;
  transition: opacity 0.15s ease, background-color 0.15s ease;
}

.msg-more-btn:hover,
.msg-more-btn:focus {
  opacity: 1;
  background-color: var(--bs-secondary-bg);
  color: var(--bs-body-color);
}

/* บน Desktop ให้จางลงตอนยังไม่ชี้เมาส์ แต่บนมือถือแสดงตลอดเพื่อให้แตะได้ง่าย */
@media (hover: hover) {
  .msg-more-btn {
    opacity: 0;
  }

  .chat-message:hover .msg-more-btn,
  .msg-more-btn:focus,
  .msg-menu-wrapper:focus-within .msg-more-btn {
    opacity: 1;
  }
}

.msg-dropdown {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 4px;
  min-width: 120px;
  padding: 4px;
  z-index: 20;
}

.msg-dropdown-item {
  width: 100%;
  border: 0;
  background: transparent;
  color: var(--bs-body-color);
  font-size: 13px;
  padding: 7px 10px;
  border-radius: 6px;
  text-align: left;
  display: flex;
  align-items: center;
  cursor: pointer;
}

.msg-dropdown-item:hover {
  background-color: var(--bs-tertiary-bg);
}

/* Bubble */
.chat-bubble {
  padding: 9px 14px;
  border-radius: 16px;
  font-size: 14px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}

.bubble-mine {
  background: #2563eb;
  color: white;
  border-bottom-right-radius: 4px;
}

.bubble-other {
  background: var(--bs-tertiary-bg);
  color: var(--bs-body-color);
  border: 1px solid var(--bs-border-color);
  border-bottom-left-radius: 4px;
}

.bubble-deleted {
  background: var(--bs-secondary-bg);
  color: var(--bs-secondary-color);
  font-style: italic;
}

/* Message Time */
.chat-meta {
  font-size: 10px;
  color: var(--bs-secondary-color);
  margin-top: 4px;
  padding: 0 5px;
}

.chat-mine .chat-meta {
  text-align: right;
}

.chat-other .chat-meta {
  text-align: left;
}

/* Input — เว้นระยะให้พ้น Home Indicator ของ iPhone */
.chat-input-area {
  padding: 10px 12px calc(10px + env(safe-area-inset-bottom));
  background: var(--bs-body-bg);
}

/* font-size 16px ป้องกัน iPhone Safari ซูมหน้าจออัตโนมัติตอนแตะพิมพ์ */
.chat-input {
  border-radius: 25px;
  padding: 9px 16px;
  font-size: 16px;
}

.chat-send-btn {
  width: 44px;
  min-width: 44px;
  height: 44px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* Responsive Mobile */
@media (max-width: 576px) {
  .chat-message {
    max-width: 88%;
  }

  .chat-avatar {
    width: 30px;
    height: 30px;
    min-width: 30px;
  }

  .avatar-fallback {
    font-size: 13px;
  }

  .chat-bubble {
    font-size: 14px;
  }
}
</style>