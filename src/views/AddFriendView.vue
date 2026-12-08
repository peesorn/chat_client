<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { friendApi } from '../api/friend'
import { conversationApi } from '../api/conversation'
import { alertToast, alertConfirm } from '../utils/alert'

const router = useRouter()
const authStore = useAuthStore()

// แท็บปัจจุบัน: 'search' | 'friends' | 'incoming' | 'outgoing'
const activeTab = ref('search')

// State ค้นหา
const keyword = ref('')
const searchResults = ref([])
const searching = ref(false)
const hasSearched = ref(false)

// State คำขอเป็นเพื่อน, รายชื่อเพื่อน และรายการห้องแชตที่มีอยู่แล้ว
const incomingList = ref([])
const outgoingList = ref([])
const friendList = ref([])
const conversationList = ref([])
const loadingRequests = ref(false)

// แคชข้อมูลผู้ใช้แบบ { [userId]: userObject } เพื่อแปลง ID เป็นชื่อ
const userMap = ref({})

// เก็บ ID ที่กำลังกดปุ่มอยู่ เพื่อกันกดเบิ้ล
const busyIds = ref(new Set())

// Helpers รองรับคีย์ทั้ง snake_case และ PascalCase จาก Go
const getId = (obj) => String(obj?.id || obj?.Id || obj?._id || obj?.ID || obj?.user_id || '')
const getSenderId = (req) => String(req?.sender_id || req?.SenderID || req?.SenderId || getId(req?.sender) || '')
const getReceiverId = (req) => String(req?.receiver_id || req?.ReceiverID || req?.ReceiverId || getId(req?.receiver) || '')
const getUsername = (u) => u?.username || u?.Username || ''
const getDisplayName = (u) => u?.display_name || u?.DisplayName || getUsername(u) || ''

// เช็กว่าคำขอยังเป็น pending อยู่หรือไม่ (ตัด accepted / rejected ออก)
const isPending = (req) => {
  const status = String(req?.status || req?.Status || 'pending').toLowerCase()
  return status === 'pending'
}

const myId = computed(() => getId(authStore.user?.data || authStore.user))

// ดึง userId ของเพื่อนจากก้อนข้อมูล friendship ทุกรูปแบบ
const getFriendUserId = (f) => {
  const nestedFriendId = String(f?.friend_id || f?.FriendID || getId(f?.friend) || '')
  if (nestedFriendId && nestedFriendId !== myId.value) return nestedFriendId

  const u1 = String(f?.user1_id || f?.User1ID || f?.user_id || f?.UserID || '')
  const u2 = String(f?.user2_id || f?.User2ID || '')
  if (u1 || u2) {
    if (u1 && u1 !== myId.value) return u1
    if (u2 && u2 !== myId.value) return u2
  }

  const directId = getId(f)
  return directId && directId !== myId.value ? directId : ''
}

// ดึง userId ของคู่สนทนาจากห้องแชตเดี่ยว (ไม่นับห้องกลุ่ม)
const getConversationOtherUserId = (conv) => {
  if (!conv || String(conv.type || conv.Type || '').toLowerCase() === 'group') return ''

  const other = conv.other_user || conv.OtherUser
  const direct = String(
    getId(other) ||
    conv.other_user_id ||
    conv.OtherUserID ||
    other?.UserID ||
    ''
  ).trim()
  if (direct && direct !== myId.value) return direct

  const members = conv.members || conv.participants || conv.member_ids || conv.Members || []
  if (Array.isArray(members)) {
    for (const m of members) {
      const uid = String(typeof m === 'string' ? m : getId(m)).trim()
      if (uid && uid !== myId.value) return uid
    }
  }
  return ''
}

// ดึง username ของคู่สนทนาเผื่อฝั่ง Go ไม่ได้แนบ other_user.id มา
const getConversationOtherUsername = (conv) => {
  if (!conv || String(conv.type || conv.Type || '').toLowerCase() === 'group') return ''
  const other = conv.other_user || conv.OtherUser
  return String(getUsername(other) || '').trim().toLowerCase()
}

// รวมทั้ง ID และ Username ของเพื่อนที่มีห้องแชตเดี่ยวกับเราอยู่แล้ว
const chattedUserIds = computed(() => {
  return new Set(
    conversationList.value
      .map((conv) => getConversationOtherUserId(conv))
      .filter(Boolean)
  )
})

const chattedUsernames = computed(() => {
  return new Set(
    conversationList.value
      .map((conv) => getConversationOtherUsername(conv))
      .filter(Boolean)
  )
})

// ตรวจว่าเพื่อนคนนี้มีห้องแชตแล้วหรือยัง (เช็กทั้ง userId และ username)
const hasExistingChat = (userId, userObj = null) => {
  const id = String(userId || '').trim()
  if (id && chattedUserIds.value.has(id)) return true

  const uname = String(getUsername(userObj) || '').trim().toLowerCase()
  if (uname && chattedUsernames.value.has(uname)) return true

  return false
}

// ดึง Object ผู้ใช้ของแต่ละรายการ (ถ้า Go แนบมาให้ใช้เลย ถ้ายังให้หยิบจาก userMap)
const getIncomingUser = (req) => req?.sender || userMap.value[getSenderId(req)] || null
const getOutgoingUser = (req) => req?.receiver || userMap.value[getReceiverId(req)] || null
const getFriendUser = (f) => {
  if (f?.friend) return f.friend
  if (getUsername(f) || f?.display_name || f?.DisplayName) return f
  const fid = getFriendUserId(f)
  return fid ? userMap.value[fid] || null : null
}

// รวม ID ของเพื่อนที่เป็นเพื่อนกันแล้ว
const friendIds = computed(() => {
  return new Set(friendList.value.map((f) => getFriendUserId(f)).filter(Boolean))
})

// เก็บชุด receiver_id ที่เราส่งคำขอไปแล้ว (เฉพาะที่ยัง pending)
const sentReceiverIds = computed(() => {
  return new Set(outgoingList.value.map((r) => getReceiverId(r)).filter(Boolean))
})

// เก็บชุด sender_id ที่ส่งคำขอมาหาเราอยู่ (เฉพาะที่ยัง pending)
const receivedSenderIds = computed(() => {
  return new Set(incomingList.value.map((r) => getSenderId(r)).filter(Boolean))
})

const getInitial = (user) => {
  const name = getDisplayName(user) || '?'
  return name.charAt(0).toUpperCase()
}

// ดึงข้อมูลผู้ใช้เฉพาะ ID ที่ยังไม่มีใน userMap (ยิงพร้อมกันแบบขนาน)
const fetchMissingUsers = async (ids) => {
  const uniqueIds = [...new Set(ids)].filter((id) => id && !userMap.value[id])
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
    if (user) updated[id] = user
  }
  userMap.value = updated
}

// โหลดรายการคำขอเข้า-ออก + รายชื่อเพื่อน + รายการห้องแชตที่มีอยู่แล้ว
const loadRequests = async () => {
  loadingRequests.value = true
  try {
    const [incoming, outgoing, friends, conversations] = await Promise.all([
      friendApi.getIncomingRequests().catch(() => []),
      friendApi.getOutgoingRequests().catch(() => []),
      friendApi.getFriends().catch(() => []),
      conversationApi.getMyConversations().catch(() => []),
    ])

    incomingList.value = (Array.isArray(incoming) ? incoming : []).filter(isPending)
    outgoingList.value = (Array.isArray(outgoing) ? outgoing : []).filter(isPending)
    friendList.value = Array.isArray(friends) ? friends : []
    conversationList.value = Array.isArray(conversations) ? conversations : []

    const idsToFetch = [
      ...incomingList.value.filter((r) => !r.sender).map((r) => getSenderId(r)),
      ...outgoingList.value.filter((r) => !r.receiver).map((r) => getReceiverId(r)),
      ...friendList.value
        .filter((f) => !f.friend && !getUsername(f))
        .map((f) => getFriendUserId(f)),
    ]
    await fetchMissingUsers(idsToFetch)
  } finally {
    loadingRequests.value = false
  }
}

// ค้นหาผู้ใช้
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

    searchResults.value = (Array.isArray(list) ? list : []).filter((u) => {
      const uid = getId(u)
      if (uid && myId.value) return uid !== myId.value
      const uname = getUsername(u)
      const myUname = getUsername(authStore.user?.data || authStore.user)
      if (uname && myUname) return uname !== myUname
      return true
    })
  } catch (err) {
    const msg = err.response?.data?.message || err.response?.data?.error || 'ค้นหาไม่สำเร็จ'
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

// ส่งคำขอเป็นเพื่อน
const handleSendRequest = async (targetUser) => {
  const targetId = getId(targetUser)
  if (!targetId) return

  busyIds.value.add(targetId)
  try {
    await friendApi.sendRequest(targetId)
    userMap.value = { ...userMap.value, [targetId]: targetUser }
    alertToast.success(`ส่งคำขอเป็นเพื่อนถึง ${getDisplayName(targetUser)} แล้ว`)
    await loadRequests()
  } catch (err) {
    const msg = err.response?.data?.message || err.response?.data?.error || 'ส่งคำขอไม่สำเร็จ'
    alertToast.error(msg)
  } finally {
    busyIds.value.delete(targetId)
  }
}

// ตอบรับคำขอ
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
    const msg = err.response?.data?.message || err.response?.data?.error || 'ดำเนินการไม่สำเร็จ'
    alertToast.error(msg)
  } finally {
    busyIds.value.delete(key)
  }
}

// ปฏิเสธคำขอ
const handleReject = async (req) => {
  const ok = await alertConfirm('ปฏิเสธคำขอเป็นเพื่อน?', 'คุณต้องการปฏิเสธคำขอนี้ใช่หรือไม่')
  if (!ok) return

  const reqId = getId(req) || getSenderId(req)
  busyIds.value.add(reqId)
  try {
    await friendApi.rejectRequest(reqId)
    alertToast.success('ปฏิเสธคำขอแล้ว')
    incomingList.value = incomingList.value.filter(
      (item) => (getId(item) || getSenderId(item)) !== reqId
    )
  } catch (err) {
    const msg = err.response?.data?.message || err.response?.data?.error || 'ดำเนินการไม่สำเร็จ'
    alertToast.error(msg)
  } finally {
    busyIds.value.delete(reqId)
  }
}

// ยกเลิกคำขอที่ส่งไป
const handleCancel = async (req) => {
  const ok = await alertConfirm('ยกเลิกคำขอ?', 'คุณต้องการยกเลิกคำขอเป็นเพื่อนที่ส่งไปใช่หรือไม่')
  if (!ok) return

  const receiverId = getReceiverId(req)
  const key = getId(req) || receiverId
  if (!receiverId) return

  busyIds.value.add(key)
  try {
    await friendApi.cancelRequest(receiverId)
    alertToast.success('ยกเลิกคำขอแล้ว')
    outgoingList.value = outgoingList.value.filter(
      (item) => (getId(item) || getReceiverId(item)) !== key
    )
  } catch (err) {
    const msg = err.response?.data?.message || err.response?.data?.error || 'ยกเลิกไม่สำเร็จ'
    alertToast.error(msg)
  } finally {
    busyIds.value.delete(key)
  }
}

// กดปุ่ม "แชท" -> สร้างห้องแชตตรง (POST /conversations) แล้วพาเข้าหน้าแชต
const handleStartChat = async (targetUserId) => {
  if (!targetUserId) return

  const busyKey = `chat_${targetUserId}`
  busyIds.value.add(busyKey)
  try {
    const conversation = await conversationApi.createOrGetDirect(targetUserId)
    const conversationId = getId(conversation)

    router.push({
      name: 'chat',
      query: conversationId ? { conversationId } : {},
    })
  } catch (err) {
    const msg = err.response?.data?.message || err.response?.data?.error || 'เปิดห้องแชตไม่สำเร็จ'
    alertToast.error(msg)
  } finally {
    busyIds.value.delete(busyKey)
  }
}

onMounted(() => {
  loadRequests()
})
</script>

<template>
  <div class="friends-page flex-grow-1">
    <div class="friends-container mx-auto">
      <!-- หัวข้อหน้า -->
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

      <!-- แท็บสลับโหมด (มือถือเป็น Grid 2x2 เห็นครบ 4 แท็บไม่ล้นจอ / iPad & Laptop เรียงแนวนอน) -->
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

      <!-- แท็บ 1: ค้นหาและเพิ่มเพื่อน -->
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
            <button type="submit" class="btn btn-primary px-3 px-md-4" :disabled="searching">
              <span v-if="searching" class="spinner-border spinner-border-sm me-1"></span>
              ค้นหา
            </button>
          </div>
        </form>

        <!-- สถานะกำลังโหลด -->
        <div v-if="searching" class="text-center py-5 text-body-secondary">
          <div class="spinner-border text-primary mb-2" role="status"></div>
          <p class="small mb-0">กำลังค้นหาผู้ใช้...</p>
        </div>

        <!-- รายการผลค้นหา -->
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

              <!-- ปุ่มสถานะ -->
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

        <!-- ค้นหาแล้วไม่พบ -->
        <div
          v-else-if="hasSearched"
          class="text-center py-5 px-3 bg-body-tertiary border border-secondary-subtle rounded-4 text-body-secondary"
        >
          <i class="bi bi-emoji-frown fs-1 d-block mb-2 opacity-50"></i>
          <p class="mb-0">ไม่พบผู้ใช้ที่ตรงกับ "{{ keyword }}"</p>
        </div>

        <!-- ยังไม่ได้เริ่มค้นหา -->
        <div
          v-else
          class="text-center py-5 px-3 bg-body-tertiary border border-secondary-subtle rounded-4 text-body-secondary"
        >
          <i class="bi bi-people fs-1 d-block mb-2 text-primary opacity-50"></i>
          <p class="mb-0">พิมพ์ชื่อเพื่อนที่ต้องการค้นหาในช่องด้านบน</p>
        </div>
      </div>

      <!-- แท็บ 2: เพื่อนทั้งหมด -->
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
                  <div v-if="getUsername(getFriendUser(f))" class="small text-body-secondary text-truncate">
                    @{{ getUsername(getFriendUser(f)) }}
                  </div>
                </div>
              </div>

              <!-- แสดงปุ่มแชทเฉพาะเพื่อนที่ยังไม่มีห้องสนทนา -->
              <button
                v-if="!hasExistingChat(getFriendUserId(f), getFriendUser(f))"
                class="btn btn-primary btn-sm flex-shrink-0 px-3"
                :disabled="busyIds.has(`chat_${getFriendUserId(f)}`)"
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

      <!-- แท็บ 3: คำขอที่ได้รับ -->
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

      <!-- แท็บ 4: คำขอที่ส่งไป -->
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
/* === 1. Mobile / iPhone (< 768px) === */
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

/* บนมือถือจัดเป็น 2x2 เห็นครบ 4 แท็บ ไม่มีล้นขอบขวา */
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

/* font-size 16px ป้องกัน iPhone Safari ซูมอัตโนมัติตอนแตะพิมพ์ */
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

/* === 2. iPad / Tablet (768px – 1199px) === */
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

/* === 3. Laptop / Desktop (>= 1200px) === */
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