
<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { friendApi } from '../api/friend'
import { conversationApi } from '../api/conversation'
import { alertToast, alertConfirm } from '../utils/alert'

const router = useRouter()
const authStore = useAuthStore()

// แท็บปัจจุบัน
const activeTab = ref('search')

// State ค้นหา
const keyword = ref('')
const searchResults = ref([])
const searching = ref(false)
const hasSearched = ref(false)

// State รายการต่าง ๆ
const incomingList = ref([])
const outgoingList = ref([])
const friendList = ref([])
const conversationList = ref([])
const loadingRequests = ref(false)

// Cache ข้อมูลผู้ใช้
const userMap = ref({})

// ป้องกันการกดปุ่มซ้ำ
const busyIds = ref(new Set())

// ==========================================
// Helper Functions
// ==========================================

// ดึง User ID จาก User Object
const getId = (obj) => {
  if (!obj) return ''

  const id =
    obj.user_id ||
    obj.UserID ||
    obj.userId ||
    obj.id ||
    obj.Id ||
    obj._id ||
    obj.ID ||
    ''

  return String(id).trim()
}

// ดึงข้อมูลผู้ใช้ปัจจุบัน
const myId = computed(() => {
  return getId(authStore.user?.data || authStore.user)
})

const getUsername = (u) => {
  return u?.username || u?.Username || ''
}

const getDisplayName = (u) => {
  return (
    u?.display_name ||
    u?.DisplayName ||
    getUsername(u) ||
    ''
  )
}

const getSenderId = (req) => {
  return String(
    req?.sender_id ||
    req?.SenderID ||
    req?.SenderId ||
    getId(req?.sender) ||
    ''
  ).trim()
}

const getReceiverId = (req) => {
  return String(
    req?.receiver_id ||
    req?.ReceiverID ||
    req?.ReceiverId ||
    getId(req?.receiver) ||
    ''
  ).trim()
}

// ==========================================
// ดึง User ID ของเพื่อน
// ==========================================

const getFriendUserId = (f) => {
  if (!f) return "";

  // Backend ส่ง other_user_id มาโดยตรง
  const otherUserId =
    f.other_user_id ||
    f.OtherUserID ||
    f.otherUserId;

  if (otherUserId) {
    return String(otherUserId).trim();
  }

  // กรณีมี Object friend
  const friend =
    f.friend ||
    f.Friend ||
    f.user ||
    f.User;

  if (friend) {
    const friendId = getId(friend);

    if (friendId && friendId !== myId.value) {
      return friendId;
    }
  }

  // กรณีมี friend_id
  const friendId =
    f.friend_id ||
    f.FriendID ||
    f.friend_user_id ||
    f.FriendUserID;

  if (friendId) {
    return String(friendId).trim();
  }

  // กรณีมี user1_id และ user2_id
  const u1 = String(
    f.user1_id || f.User1ID || ""
  ).trim();

  const u2 = String(
    f.user2_id || f.User2ID || ""
  ).trim();

  if (u1 === myId.value) return u2;
  if (u2 === myId.value) return u1;

  console.error("Cannot find friend user ID:", f);

  return "";
};

// ==========================================
// Friendship Status
// ==========================================

const isPending = (req) => {
  const status = String(
    req?.status ||
    req?.Status ||
    'pending'
  ).toLowerCase()

  return status === 'pending'
}

// ==========================================
// Conversation Helpers
// ==========================================

const getConversationOtherUserId = (conv) => {
  if (
    !conv ||
    String(conv.type || conv.Type || '').toLowerCase() === 'group'
  ) {
    return ''
  }

  const other =
    conv.other_user ||
    conv.OtherUser

  const direct = String(
    getId(other) ||
    conv.other_user_id ||
    conv.OtherUserID ||
    ''
  ).trim()

  if (direct && direct !== myId.value) {
    return direct
  }

  const members =
    conv.members ||
    conv.participants ||
    conv.member_ids ||
    conv.Members ||
    []

  if (Array.isArray(members)) {
    for (const m of members) {
      const uid = String(
        typeof m === 'string' ? m : getId(m)
      ).trim()

      if (uid && uid !== myId.value) {
        return uid
      }
    }
  }

  return ''
}

const getConversationOtherUsername = (conv) => {
  if (
    !conv ||
    String(conv.type || conv.Type || '').toLowerCase() === 'group'
  ) {
    return ''
  }

  const other =
    conv.other_user ||
    conv.OtherUser

  return String(
    getUsername(other) || ''
  ).trim().toLowerCase()
}

const chattedUserIds = computed(() => {
  return new Set(
    conversationList.value
      .map(getConversationOtherUserId)
      .filter(Boolean)
  )
})

const chattedUsernames = computed(() => {
  return new Set(
    conversationList.value
      .map(getConversationOtherUsername)
      .filter(Boolean)
  )
})

const hasExistingChat = (userId, userObj = null) => {
  const id = String(userId || '').trim()

  if (id && chattedUserIds.value.has(id)) {
    return true
  }

  const uname = String(
    getUsername(userObj) || ''
  ).trim().toLowerCase()

  if (uname && chattedUsernames.value.has(uname)) {
    return true
  }

  return false
}

// ==========================================
// User Object Helpers
// ==========================================

const getIncomingUser = (req) => {
  return req?.sender ||
    userMap.value[getSenderId(req)] ||
    null
}

const getOutgoingUser = (req) => {
  return req?.receiver ||
    userMap.value[getReceiverId(req)] ||
    null
}

const getFriendUser = (f) => {
  if (!f) return null;

  const friend =
    f.friend ||
    f.Friend ||
    f.user ||
    f.User;

  if (friend) return friend;

  if (
    getUsername(f) ||
    f.display_name ||
    f.DisplayName
  ) {
    return f;
  }

  const fid = getFriendUserId(f);

  return fid
    ? userMap.value[fid] || null
    : null;
};

// ==========================================
// Computed IDs
// ==========================================

const friendIds = computed(() => {
  return new Set(
    friendList.value
      .map(getFriendUserId)
      .filter(Boolean)
  )
})

const sentReceiverIds = computed(() => {
  return new Set(
    outgoingList.value
      .map(getReceiverId)
      .filter(Boolean)
  )
})

const receivedSenderIds = computed(() => {
  return new Set(
    incomingList.value
      .map(getSenderId)
      .filter(Boolean)
  )
})

// ==========================================
// Avatar
// ==========================================

const getInitial = (user) => {
  const name = getDisplayName(user) || '?'
  return name.charAt(0).toUpperCase()
}

// ==========================================
// Fetch Missing Users
// ==========================================

const fetchMissingUsers = async (ids) => {
  const uniqueIds = [
    ...new Set(ids)
  ].filter((id) => id && !userMap.value[id])

  if (uniqueIds.length === 0) return

  const results = await Promise.all(
    uniqueIds.map(async (id) => {
      try {
        const user = await friendApi.getUserById(id)
        return [id, user]
      } catch {
        return [id, null]
      }
    })
  )

  const updated = { ...userMap.value }

  for (const [id, user] of results) {
    if (user) {
      updated[id] = user
    }
  }

  userMap.value = updated
}

// ==========================================
// Load Requests / Friends / Conversations
// ==========================================

const loadRequests = async () => {
  loadingRequests.value = true

  try {
    const [
      incoming,
      outgoing,
      friends,
      conversations
    ] = await Promise.all([
      friendApi.getIncomingRequests().catch(() => []),
      friendApi.getOutgoingRequests().catch(() => []),
      friendApi.getFriends().catch(() => []),
      conversationApi.getMyConversations().catch(() => [])
    ])

    incomingList.value = (
      Array.isArray(incoming) ? incoming : []
    ).filter(isPending)

    outgoingList.value = (
      Array.isArray(outgoing) ? outgoing : []
    ).filter(isPending)

    friendList.value = Array.isArray(friends)
      ? friends
      : []

    conversationList.value = Array.isArray(conversations)
      ? conversations
      : []


    const idsToFetch = [
      ...incomingList.value
        .filter((r) => !r.sender)
        .map(getSenderId),

      ...outgoingList.value
        .filter((r) => !r.receiver)
        .map(getReceiverId),

      ...friendList.value
        .filter((f) => !getFriendUser(f))
        .map(getFriendUserId)
    ]

    await fetchMissingUsers(idsToFetch)

  } catch (err) {
    console.error('Load friends error:', err)
    alertToast.error('โหลดข้อมูลเพื่อนไม่สำเร็จ')
  } finally {
    loadingRequests.value = false
  }
}

// ==========================================
// Search Users
// ==========================================

const handleSearch = async () => {
  const q = keyword.value.trim()

  if (!q) {
    searchResults.value = []
    hasSearched.value = false
    return
  }

  searching.value = true
  hasSearched.value = true

  try {
    const list = await friendApi.searchUsers(q)

    searchResults.value = (
      Array.isArray(list) ? list : []
    ).filter((u) => {
      const uid = getId(u)

      if (uid && myId.value) {
        return uid !== myId.value
      }

      const uname = getUsername(u)
      const myUname = getUsername(
        authStore.user?.data || authStore.user
      )

      if (uname && myUname) {
        return uname !== myUname
      }

      return true
    })

  } catch (err) {
    const msg =
      err.response?.data?.message ||
      err.response?.data?.error ||
      'ค้นหาไม่สำเร็จ'

    alertToast.error(msg)
    searchResults.value = []
  } finally {
    searching.value = false
  }
}

const clearSearch = () => {
  keyword.value = ''
  searchResults.value = []
  hasSearched.value = false
}

// ==========================================
// Send Friend Request
// ==========================================

const handleSendRequest = async (targetUser) => {
  const targetId = getId(targetUser)

  if (!targetId) {
    alertToast.error('ไม่พบ User ID')
    return
  }

  busyIds.value.add(targetId)

  try {
    await friendApi.sendRequest(targetId)

    userMap.value = {
      ...userMap.value,
      [targetId]: targetUser
    }

    alertToast.success(
      `ส่งคำขอเป็นเพื่อนถึง ${getDisplayName(targetUser)} แล้ว`
    )

    await loadRequests()

  } catch (err) {
    const msg =
      err.response?.data?.message ||
      err.response?.data?.error ||
      'ส่งคำขอไม่สำเร็จ'

    alertToast.error(msg)
  } finally {
    busyIds.value.delete(targetId)
  }
}

// ==========================================
// Accept Friend Request
// ==========================================

const handleAccept = async (req) => {
  const senderId = getSenderId(req)
  const key = getId(req) || senderId

  if (!senderId) return

  busyIds.value.add(key)

  try {
    await friendApi.acceptRequest(senderId)

    alertToast.success('รับเป็นเพื่อนเรียบร้อยแล้ว')

    await loadRequests()

  } catch (err) {
    const msg =
      err.response?.data?.message ||
      err.response?.data?.error ||
      'ดำเนินการไม่สำเร็จ'

    alertToast.error(msg)
  } finally {
    busyIds.value.delete(key)
  }
}

// ==========================================
// Reject Friend Request
// ==========================================

const handleReject = async (req) => {
  const ok = await alertConfirm(
    'ปฏิเสธคำขอเป็นเพื่อน?',
    'คุณต้องการปฏิเสธคำขอนี้ใช่หรือไม่'
  )

  if (!ok) return

  const reqId = getId(req) || getSenderId(req)

  if (!reqId) return

  busyIds.value.add(reqId)

  try {
    await friendApi.rejectRequest(reqId)

    alertToast.success('ปฏิเสธคำขอแล้ว')

    incomingList.value = incomingList.value.filter(
      (item) => {
        return (
          (getId(item) || getSenderId(item)) !== reqId
        )
      }
    )

  } catch (err) {
    const msg =
      err.response?.data?.message ||
      err.response?.data?.error ||
      'ดำเนินการไม่สำเร็จ'

    alertToast.error(msg)
  } finally {
    busyIds.value.delete(reqId)
  }
}

// ==========================================
// Cancel Friend Request
// ==========================================

const handleCancel = async (req) => {
  const ok = await alertConfirm(
    'ยกเลิกคำขอ?',
    'คุณต้องการยกเลิกคำขอเป็นเพื่อนที่ส่งไปใช่หรือไม่'
  )

  if (!ok) return

  const receiverId = getReceiverId(req)
  const key = getId(req) || receiverId

  if (!receiverId) return

  busyIds.value.add(key)

  try {
    await friendApi.cancelRequest(receiverId)

    alertToast.success('ยกเลิกคำขอแล้ว')

    outgoingList.value = outgoingList.value.filter(
      (item) => {
        return (
          (getId(item) || getReceiverId(item)) !== key
        )
      }
    )

  } catch (err) {
    const msg =
      err.response?.data?.message ||
      err.response?.data?.error ||
      'ยกเลิกไม่สำเร็จ'

    alertToast.error(msg)
  } finally {
    busyIds.value.delete(key)
  }
}

// ==========================================
// Start Chat
// ==========================================

const handleStartChat = async (targetUserId) => {
  const userId = String(targetUserId || '').trim()

  if (!userId) {
    alertToast.error('ไม่พบ User ID ของเพื่อน')
    return
  }

  if (userId === myId.value) {
    alertToast.error('ไม่สามารถแชทกับตัวเองได้')
    return
  }

  const busyKey = `chat_${userId}`

  if (busyIds.value.has(busyKey)) return

  busyIds.value.add(busyKey)

  try {
    const conversation =
      await conversationApi.createOrGetDirect(userId)


    const conversationId =
      conversation?.id ||
      conversation?.Id ||
      conversation?._id ||
      conversation?.ID ||
      conversation?.conversation_id ||
      conversation?.ConversationID ||
      conversation?.conversationId

    if (!conversationId) {
      console.error(
        'Conversation ID not found:',
        conversation
      )

      alertToast.error('ไม่พบ Conversation ID จาก Server')
      return
    }

    await router.push({
      name: 'chat',
      query: {
        conversationId: String(conversationId)
      }
    })

  } catch (err) {
    console.error('Create conversation error:', err)

    const msg =
      err.response?.data?.message ||
      err.response?.data?.error ||
      'เปิดห้องแชตไม่สำเร็จ'

    alertToast.error(msg)

  } finally {
    busyIds.value.delete(busyKey)
  }
}

// ==========================================
// Mounted
// ==========================================

onMounted(() => {
  loadRequests()
})
</script>

<template>
  <div class="friends-page flex-grow-1">
    <div class="friends-container mx-auto">

      <!-- Header -->
      <div class="d-flex align-items-center justify-content-between mb-3 mb-md-4">
        <div class="min-w-0">
          <h4 class="fw-semibold text-body mb-1 page-title">
            <i class="bi bi-person-plus-fill text-primary me-2"></i>เพื่อน
          </h4>
          <p class="text-body-secondary small mb-0">
            ค้นหาเพื่อน จัดการคำขอ หรือกดแชทเพื่อสร้างห้องสนทนาใหม่
          </p>
        </div>
      </div>

      <!-- Tabs -->
      <ul class="nav nav-pills tabs-nav mb-3 mb-md-4">

        <li class="nav-item">
          <button
            class="nav-link tab-btn d-flex align-items-center justify-content-center gap-1"
            :class="{ active: activeTab === 'search' }"
            @click="activeTab = 'search'"
          >
            <i class="bi bi-search"></i>
            <span class="text-truncate">ค้นหาเพื่อน</span>
          </button>
        </li>

        <li class="nav-item">
          <button
            class="nav-link tab-btn d-flex align-items-center justify-content-center gap-1"
            :class="{ active: activeTab === 'friends' }"
            @click="activeTab = 'friends'; loadRequests()"
          >
            <i class="bi bi-people-fill"></i>
            <span class="text-truncate">เพื่อนทั้งหมด</span>
            <span v-if="friendList.length > 0" class="badge rounded-pill text-bg-success">
              {{ friendList.length }}
            </span>
          </button>
        </li>

        <li class="nav-item">
          <button
            class="nav-link tab-btn d-flex align-items-center justify-content-center gap-1"
            :class="{ active: activeTab === 'incoming' }"
            @click="activeTab = 'incoming'; loadRequests()"
          >
            <i class="bi bi-inbox-fill"></i>
            <span class="text-truncate">คำขอที่ได้รับ</span>
            <span v-if="incomingList.length > 0" class="badge rounded-pill text-bg-danger">
              {{ incomingList.length }}
            </span>
          </button>
        </li>

        <li class="nav-item">
          <button
            class="nav-link tab-btn d-flex align-items-center justify-content-center gap-1"
            :class="{ active: activeTab === 'outgoing' }"
            @click="activeTab = 'outgoing'; loadRequests()"
          >
            <i class="bi bi-send-fill"></i>
            <span class="text-truncate">คำขอที่ส่งไป</span>
            <span v-if="outgoingList.length > 0" class="badge rounded-pill text-bg-secondary">
              {{ outgoingList.length }}
            </span>
          </button>
        </li>

      </ul>

      <!-- Search Tab -->
      <div v-if="activeTab === 'search'">

        <form @submit.prevent="handleSearch" class="mb-3 mb-md-4 search-form">
          <div class="input-group">
            <span class="input-group-text bg-body-tertiary border-secondary-subtle text-body-secondary">
              <i class="bi bi-search"></i>
            </span>

            <input
              v-model="keyword"
              type="search"
              enterkeyhint="search"
              class="form-control search-input bg-body-tertiary border-secondary-subtle"
              placeholder="พิมพ์ username หรืออีเมล..."
            />

            <button
              v-if="keyword"
              type="button"
              class="btn btn-outline-secondary px-2 px-md-3"
              @click="clearSearch"
              title="ล้างคำค้นหา"
            >
              <i class="bi bi-x-lg"></i>
            </button>

            <button
              type="submit"
              class="btn btn-primary px-3 px-md-4"
              :disabled="searching"
            >
              <span v-if="searching" class="spinner-border spinner-border-sm me-1"></span>
              ค้นหา
            </button>
          </div>
        </form>

        <div v-if="searching" class="text-center py-5 text-body-secondary">
          <div class="spinner-border text-primary mb-2" role="status"></div>
          <p class="small mb-0">กำลังค้นหาผู้ใช้...</p>
        </div>

        <!-- Search Results -->
        <div v-else-if="searchResults.length > 0" class="cards-grid">

          <div
            v-for="user in searchResults"
            :key="getId(user)"
            class="card friend-card bg-body-tertiary border border-secondary-subtle rounded-3"
          >
            <div class="card-body friend-card-body">

              <div class="d-flex align-items-center gap-3 min-w-0 flex-grow-1">
                <div class="user-avatar rounded-circle bg-primary bg-opacity-25 text-primary fw-semibold d-flex align-items-center justify-content-center flex-shrink-0">
                  {{ getInitial(user) }}
                </div>

                <div class="min-w-0 flex-grow-1">
                  <div class="fw-medium text-body text-truncate">
                    {{ getDisplayName(user) }}
                  </div>
                  <div class="small text-body-secondary text-truncate">
                    @{{ getUsername(user) }}
                  </div>
                </div>
              </div>

              <div class="card-actions d-flex align-items-center justify-content-end gap-2 flex-shrink-0">

                <template v-if="friendIds.has(getId(user))">

                  <span class="badge text-bg-success bg-opacity-25 text-success border border-success-subtle py-2 px-2">
                    เพื่อนกันแล้ว
                  </span>

                  <button
                    v-if="!hasExistingChat(getId(user), user)"
                    class="btn btn-primary btn-sm action-btn"
                    :disabled="busyIds.has(`chat_${getId(user)}`)"
                    @click="handleStartChat(getId(user))"
                  >
                    <span
                      v-if="busyIds.has(`chat_${getId(user)}`)"
                      class="spinner-border spinner-border-sm me-1"
                    ></span>
                    <i v-else class="bi bi-chat-dots-fill me-1"></i>
                    แชท
                  </button>

                </template>

                <button
                  v-else-if="sentReceiverIds.has(getId(user))"
                  class="btn btn-secondary btn-sm action-btn"
                  disabled
                >
                  <i class="bi bi-check2 me-1"></i>ส่งคำขอแล้ว
                </button>

                <button
                  v-else-if="receivedSenderIds.has(getId(user))"
                  class="btn btn-outline-primary btn-sm action-btn"
                  @click="activeTab = 'incoming'; loadRequests()"
                >
                  <i class="bi bi-inbox me-1"></i>รอคุณตอบรับ
                </button>

                <button
                  v-else
                  class="btn btn-primary btn-sm action-btn"
                  :disabled="busyIds.has(getId(user))"
                  @click="handleSendRequest(user)"
                >
                  <span
                    v-if="busyIds.has(getId(user))"
                    class="spinner-border spinner-border-sm me-1"
                  ></span>
                  <i v-else class="bi bi-person-plus me-1"></i>
                  เพิ่มเพื่อน
                </button>

              </div>
            </div>
          </div>

        </div>

        <div
          v-else-if="hasSearched"
          class="text-center py-5 px-3 bg-body-tertiary border border-secondary-subtle rounded-4 text-body-secondary"
        >
          <i class="bi bi-emoji-frown fs-1 d-block mb-2 opacity-50"></i>
          <p class="mb-0">ไม่พบผู้ใช้ที่ตรงกับ "{{ keyword }}"</p>
        </div>

        <div
          v-else
          class="text-center py-5 px-3 bg-body-tertiary border border-secondary-subtle rounded-4 text-body-secondary"
        >
          <i class="bi bi-people fs-1 d-block mb-2 text-primary opacity-50"></i>
          <p class="mb-0">พิมพ์ชื่อเพื่อนที่ต้องการค้นหาในช่องด้านบน</p>
        </div>

      </div>

      <!-- Friends Tab -->
      <div v-else-if="activeTab === 'friends'">

        <div v-if="loadingRequests" class="text-center py-5 text-body-secondary">
          <div class="spinner-border text-primary" role="status"></div>
        </div>

        <div v-else-if="friendList.length > 0" class="cards-grid">

          <div
            v-for="f in friendList"
            :key="getId(f) || getFriendUserId(f)"
            class="card friend-card bg-body-tertiary border border-secondary-subtle rounded-3"
          >
            <div class="card-body py-2 py-md-3 px-3 d-flex align-items-center justify-content-between gap-2 gap-md-3">

              <div class="d-flex align-items-center gap-3 min-w-0 flex-grow-1">

                <div class="user-avatar rounded-circle bg-primary bg-opacity-25 text-primary fw-semibold d-flex align-items-center justify-content-center flex-shrink-0">
                  {{ getInitial(getFriendUser(f)) }}
                </div>

                <div class="min-w-0 flex-grow-1">
                  <div class="fw-medium text-body text-truncate">
                    {{ getDisplayName(getFriendUser(f)) || 'ไม่ทราบชื่อผู้ใช้' }}
                  </div>

                  <div
                    v-if="getUsername(getFriendUser(f))"
                    class="small text-body-secondary text-truncate"
                  >
                    @{{ getUsername(getFriendUser(f)) }}
                  </div>
                </div>

              </div>

              <button
                v-if="!hasExistingChat(getFriendUserId(f), getFriendUser(f))"
                class="btn btn-primary btn-sm flex-shrink-0 px-3"
                :disabled="!getFriendUserId(f) || busyIds.has(`chat_${getFriendUserId(f)}`)"
                @click="handleStartChat(getFriendUserId(f))"
              >
                <span
                  v-if="busyIds.has(`chat_${getFriendUserId(f)}`)"
                  class="spinner-border spinner-border-sm me-1"
                ></span>
                <i v-else class="bi bi-chat-dots-fill me-1"></i>
                แชท
              </button>

              <span
                v-else
                class="badge text-bg-secondary bg-opacity-25 text-body-secondary border border-secondary-subtle flex-shrink-0 py-2 px-2"
              >
                มีแชทแล้ว
              </span>

            </div>
          </div>

        </div>

        <div
          v-else
          class="text-center py-5 px-3 bg-body-tertiary border border-secondary-subtle rounded-4 text-body-secondary"
        >
          <i class="bi bi-people fs-1 d-block mb-2 opacity-50"></i>
          <p class="mb-0">ยังไม่มีรายชื่อเพื่อน ลองค้นหาและเพิ่มเพื่อนได้เลย</p>
        </div>

      </div>

      <!-- Incoming Requests -->
      <div v-else-if="activeTab === 'incoming'">

        <div v-if="loadingRequests" class="text-center py-5 text-body-secondary">
          <div class="spinner-border text-primary" role="status"></div>
        </div>

        <div v-else-if="incomingList.length > 0" class="cards-grid">

          <div
            v-for="req in incomingList"
            :key="getId(req) || getSenderId(req)"
            class="card friend-card bg-body-tertiary border border-secondary-subtle rounded-3"
          >
            <div class="card-body friend-card-body">

              <div class="d-flex align-items-center gap-3 min-w-0 flex-grow-1">

                <div class="user-avatar rounded-circle bg-success bg-opacity-25 text-success fw-semibold d-flex align-items-center justify-content-center flex-shrink-0">
                  {{ getInitial(getIncomingUser(req)) }}
                </div>

                <div class="min-w-0 flex-grow-1">
                  <div class="fw-medium text-body text-truncate">
                    {{ getDisplayName(getIncomingUser(req)) || 'ไม่ทราบชื่อผู้ใช้' }}
                  </div>

                  <div class="small text-body-secondary text-truncate">
                    <span v-if="getUsername(getIncomingUser(req))">
                      @{{ getUsername(getIncomingUser(req)) }} •
                    </span>
                    ส่งคำขอเป็นเพื่อนถึงคุณ
                  </div>
                </div>

              </div>

              <div class="card-actions d-flex gap-2 flex-shrink-0">

                <button
                  class="btn btn-success btn-sm action-btn"
                  :disabled="busyIds.has(getId(req) || getSenderId(req))"
                  @click="handleAccept(req)"
                >
                  <i class="bi bi-check-lg me-1"></i>ยอมรับ
                </button>

                <button
                  class="btn btn-outline-danger btn-sm action-btn"
                  :disabled="busyIds.has(getId(req) || getSenderId(req))"
                  @click="handleReject(req)"
                >
                  ปฏิเสธ
                </button>

              </div>

            </div>
          </div>

        </div>

        <div
          v-else
          class="text-center py-5 px-3 bg-body-tertiary border border-secondary-subtle rounded-4 text-body-secondary"
        >
          <i class="bi bi-inbox fs-1 d-block mb-2 opacity-50"></i>
          <p class="mb-0">ยังไม่มีคำขอเป็นเพื่อนใหม่</p>
        </div>

      </div>

      <!-- Outgoing Requests -->
      <div v-else>

        <div v-if="loadingRequests" class="text-center py-5 text-body-secondary">
          <div class="spinner-border text-primary" role="status"></div>
        </div>

        <div v-else-if="outgoingList.length > 0" class="cards-grid">

          <div
            v-for="req in outgoingList"
            :key="getId(req) || getReceiverId(req)"
            class="card friend-card bg-body-tertiary border border-secondary-subtle rounded-3"
          >
            <div class="card-body py-2 py-md-3 px-3 d-flex align-items-center justify-content-between gap-2 gap-md-3">

              <div class="d-flex align-items-center gap-3 min-w-0 flex-grow-1">

                <div class="user-avatar rounded-circle bg-secondary bg-opacity-25 text-body fw-semibold d-flex align-items-center justify-content-center flex-shrink-0">
                  {{ getInitial(getOutgoingUser(req)) }}
                </div>

                <div class="min-w-0 flex-grow-1">
                  <div class="fw-medium text-body text-truncate">
                    {{ getDisplayName(getOutgoingUser(req)) || 'ไม่ทราบชื่อผู้ใช้' }}
                  </div>

                  <div class="small text-body-secondary text-truncate">
                    <span v-if="getUsername(getOutgoingUser(req))">
                      @{{ getUsername(getOutgoingUser(req)) }} •
                    </span>
                    รอการตอบรับ...
                  </div>
                </div>

              </div>

              <button
                class="btn btn-outline-secondary btn-sm flex-shrink-0"
                :disabled="busyIds.has(getId(req) || getReceiverId(req))"
                @click="handleCancel(req)"
              >
                ยกเลิก
              </button>

            </div>
          </div>

        </div>

        <div
          v-else
          class="text-center py-5 px-3 bg-body-tertiary border border-secondary-subtle rounded-4 text-body-secondary"
        >
          <i class="bi bi-send fs-1 d-block mb-2 opacity-50"></i>
          <p class="mb-0">ยังไม่มีคำขอที่คุณส่งออกไป</p>
        </div>

      </div>

    </div>
  </div>
</template>

<style scoped>
/* Mobile */
.friends-page {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow-x: hidden;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 14px 12px calc(24px + env(safe-area-inset-bottom));
  box-sizing: border-box;
}

.friends-container {
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.page-title {
  font-size: 1.15rem;
}

.tabs-nav {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
}

.tab-btn {
  width: 100%;
  min-height: 40px;
  padding: 6px 8px;
  font-size: 0.85rem;
}

.search-input {
  font-size: 16px;
  min-height: 44px;
}

.cards-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  width: 100%;
}

.friend-card {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.friend-card-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
  min-width: 0;
}

.card-actions {
  width: 100%;
}

.action-btn {
  flex: 1 1 auto;
  min-height: 38px;
}

.user-avatar {
  width: 40px;
  height: 40px;
}

/* Tablet */
@media (min-width: 768px) {
  .friends-page {
    padding: 24px 24px calc(28px + env(safe-area-inset-bottom));
  }

  .friends-container {
    max-width: 740px;
  }

  .page-title {
    font-size: 1.4rem;
  }

  .tabs-nav {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .tab-btn {
    width: auto;
    padding: 8px 14px;
    font-size: 0.9rem;
  }

  .search-input {
    min-height: 46px;
  }

  .cards-grid {
    gap: 12px;
  }

  .friend-card-body {
    padding: 14px 16px;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }

  .card-actions {
    width: auto;
  }

  .action-btn {
    flex: 0 0 auto;
    min-height: 36px;
    padding-left: 14px;
    padding-right: 14px;
  }

  .user-avatar {
    width: 44px;
    height: 44px;
  }
}

/* Desktop */
@media (min-width: 1200px) {
  .friends-page {
    padding: 32px 36px;
  }

  .friends-container {
    max-width: 960px;
  }

  .search-form {
    max-width: 680px;
  }

  .cards-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }

  .friend-card:hover {
    border-color: var(--bs-primary-border-subtle) !important;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.06);
  }
}
</style>
