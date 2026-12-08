<script setup>
import { ref, computed, onMounted, watch } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useAuthStore } from "../stores/auth";
import { conversationApi } from "../api/conversation";
import { alertConfirm, alertToast } from "../utils/alert";

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();

const conversations = ref([]);
const loadingConversations = ref(false);

// บนมือถือ (< 768px): ถ้าเลือกห้องแชตแล้ว หรืออยู่หน้าอื่น (เช่น เพิ่มเพื่อน) ให้แสดงฝั่งขวาเต็มจอ
const showMainOnMobile = computed(() => {
  return Boolean(route.query.conversationId) || route.name !== "chat";
});

const loadConversations = async () => {
  loadingConversations.value = true;
  try {
    const list = await conversationApi.getMyConversations();
    conversations.value = Array.isArray(list) ? list : [];
  } catch (err) {
    console.warn(
      "โหลดรายการสนทนาไม่สำเร็จ:",
      err.response?.data || err.message
    );
  } finally {
    loadingConversations.value = false;
  }
};

const getRoomName = (conv) => {
  if (conv.type === "group" && conv.name) {
    return conv.name;
  }

  return (
    conv.other_user?.display_name || conv.other_user?.username || "ไม่ทราบชื่อ"
  );
};

const getInitial = (conv) => {
  return getRoomName(conv).trim().charAt(0).toUpperCase() || "?";
};

const getAvatar = (conv) => {
  const avatar = conv.other_user?.avatar;

  if (!avatar) return "";

  if (avatar.startsWith("http://") || avatar.startsWith("https://")) {
    return avatar;
  }

  return `http://localhost:3000/${avatar.replace(/^\/+/, "")}`;
};

const formatTime = (dateStr) => {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";

  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  if (isToday) {
    return d.toLocaleTimeString("th-TH", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return d.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
};

const isActiveRoom = (convId) => {
  return route.name === "chat" && route.query.conversationId === convId;
};

const openConversation = (conv) => {
  router.push({
    name: "chat",
    query: { conversationId: conv.id },
  });
};

const backToList = () => {
  router.push({ name: "chat" });
};

const handleLogout = async () => {
  const ok = await alertConfirm(
    "ออกจากระบบ?",
    "คุณต้องการออกจากระบบบนเครื่องนี้ใช่ไหม"
  );
  if (!ok) return;

  await authStore.logout();
  alertToast.success("ออกจากระบบแล้ว");
  router.push("/login");
};

// ถ้ากดปุ่ม "แชท" มาจากหน้าเพิ่มเพื่อนแล้วได้ห้องใหม่ ให้โหลดรายการ Sidebar ใหม่ทันที
watch(
  () => route.query.conversationId,
  (newId) => {
    if (newId && !conversations.value.some((c) => c.id === newId)) {
      loadConversations();
    }
  }
);

onMounted(() => {
  loadConversations();
});
</script>

<template>
  <div class="app-shell d-flex overflow-hidden bg-body">
    <!-- Sidebar ซ้าย (เต็มจอบนมือถือเมื่อยังไม่เลือกห้อง, กว้าง 320px บนจอใหญ่) -->
    <aside
      class="sidebar-panel bg-body-tertiary border-end flex-column flex-shrink-0"
      :class="showMainOnMobile ? 'd-none d-md-flex' : 'd-flex'"
    >
      <!-- ส่วนหัว Chat Go -->
      <div
        class="px-3 border-bottom d-flex align-items-center justify-content-between flex-shrink-0"
        style="height: 60px"
      >
        <span class="fw-semibold fs-5 text-primary">
          <i class="bi bi-chat-dots-fill me-2"></i>Chat Go
        </span>
        <button @click="handleLogout" class="btn btn-outline-danger btn-sm">
          <i class="bi bi-box-arrow-right me-1"></i>ออก
        </button>
      </div>

      <!-- ปุ่มสลับหน้า -->
      <div class="p-2 border-bottom d-flex gap-2 flex-shrink-0">
        <router-link
          to="/"
          class="btn btn-sm flex-grow-1"
          :class="
            $route.name === 'chat' ? 'btn-primary' : 'btn-outline-secondary'
          "
        >
          <i class="bi bi-chat-left-text me-1"></i>แชต
        </router-link>
        <router-link
          to="/friends/add"
          class="btn btn-sm flex-grow-1"
          :class="
            $route.name === 'add-friend'
              ? 'btn-primary'
              : 'btn-outline-secondary'
          "
        >
          <i class="bi bi-person-plus me-1"></i>เพิ่มเพื่อน
        </router-link>
      </div>

      <!-- พื้นที่รายชื่อห้องแชต -->
      <div class="sidebar-list flex-grow-1 overflow-auto p-2">
        <div
          class="d-flex align-items-center justify-content-between px-2 py-1 mb-1"
        >
          <span class="text-body-secondary small fw-medium">รายการสนทนา</span>
          <button
            class="btn btn-link btn-sm text-body-secondary p-0"
            title="รีเฟรชรายการแชต"
            :disabled="loadingConversations"
            @click="loadConversations"
          >
            <i class="bi bi-arrow-clockwise"></i>
          </button>
        </div>

        <!-- กำลังโหลด -->
        <div
          v-if="loadingConversations && conversations.length === 0"
          class="text-center py-4 text-body-secondary"
        >
          <div
            class="spinner-border spinner-border-sm text-primary"
            role="status"
          ></div>
        </div>

        <!-- รายการห้องแชต -->
        <div
          v-else-if="conversations.length > 0"
          class="d-flex flex-column gap-1"
        >
          <button
            v-for="conv in conversations"
            :key="conv.id"
            type="button"
            class="btn text-start d-flex align-items-center gap-3 p-2 rounded-3 border-0 w-100"
            :class="
              isActiveRoom(conv.id)
                ? 'bg-primary bg-opacity-10 text-body'
                : 'btn-light bg-transparent text-body'
            "
            @click="openConversation(conv)"
          >
            <!-- Avatar -->
            <div
              class="rounded-circle bg-primary bg-opacity-25 text-primary fw-semibold d-flex align-items-center justify-content-center flex-shrink-0 overflow-hidden"
              style="width: 44px; height: 44px"
            >
              <!-- ถ้ามีรูป Avatar ให้แสดงรูป -->
              <img
                v-if="conv.other_user?.avatar"
                :src="getAvatar(conv)"
                :alt="getRoomName(conv)"
                class="w-100 h-100 object-fit-cover"
              />

              <!-- ถ้าไม่มีรูป ให้แสดงตัวอักษรแรก -->
              <span v-else>
                {{ getInitial(conv) }}
              </span>
            </div>

            <!-- ชื่อ + ข้อความล่าสุด -->
            <div class="flex-grow-1 min-w-0">
              <div
                class="d-flex align-items-center justify-content-between gap-2"
              >
                <span class="fw-medium text-truncate">
                  {{ getRoomName(conv) }}
                </span>

                <span
                  class="small text-body-secondary flex-shrink-0"
                  style="font-size: 0.75rem"
                >
                  {{ formatTime(conv.last_message_at || conv.updated_at) }}
                </span>
              </div>

              <div class="small text-body-secondary text-truncate">
                {{ conv.last_message_text || "เริ่มการสนทนา..." }}
              </div>
            </div>
          </button>
        </div>

        <!-- ยังไม่มีห้องแชต -->
        <div v-else class="text-center py-5 px-3 text-body-secondary small">
          <i class="bi bi-chat-square-text fs-2 d-block mb-2 opacity-50"></i>
          ยังไม่มีรายการสนทนา<br />ไปที่หน้า "เพิ่มเพื่อน" เพื่อเริ่มแชต
        </div>
      </div>
    </aside>

    <!-- พื้นที่แชตหลักฝั่งขวา -->
    <main
      class="flex-grow-1 flex-column min-w-0 h-100"
      :class="showMainOnMobile ? 'd-flex' : 'd-none d-md-flex'"
    >
      <!-- แถบปุ่มกลับเฉพาะมือถือ เมื่ออยู่หน้าอื่นที่ไม่ใช่หน้าแชต (เช่น หน้าเพิ่มเพื่อน) -->
      <div
        v-if="route.name !== 'chat'"
        class="d-md-none px-3 border-bottom d-flex align-items-center flex-shrink-0"
        style="height: 56px"
      >
        <button
          type="button"
          class="btn btn-link text-body text-decoration-none p-0 d-flex align-items-center gap-1"
          @click="backToList"
        >
          <i class="bi bi-chevron-left fs-5"></i>
          <span>กลับไปรายการแชต</span>
        </button>
      </div>

      <router-view />
    </main>
  </div>
</template>

<style scoped>
/* รองรับความสูงหน้าจอ iPhone Safari (ปรับตามแถบ URL + คีย์บอร์ดอัตโนมัติ) */
.app-shell {
  height: 100vh;
  height: 100dvh;
  width: 100%;
  padding-top: env(safe-area-inset-top);
}

.sidebar-panel {
  width: 100%;
  height: 100%;
}

.sidebar-list {
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding-bottom: calc(12px + env(safe-area-inset-bottom)) !important;
}

@media (min-width: 768px) {
  .sidebar-panel {
    width: 320px;
  }
}
</style>