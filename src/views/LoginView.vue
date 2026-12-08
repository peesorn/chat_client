<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { alertToast } from '../utils/alert'

const router = useRouter()
const authStore = useAuthStore()

const email = ref('')
const password = ref('')
const loading = ref(false)

const handleLogin = async () => {
  loading.value = true
  try {
    await authStore.login(email.value, password.value)
    alertToast.success('เข้าสู่ระบบสำเร็จ')
    router.push('/')
  } catch (err) {
    const msg = err.response?.data?.error || 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
    alertToast.error(msg)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <form @submit.prevent="handleLogin">
    <div class="mb-3">
      <label class="form-label fw-medium">อีเมล</label>
      <input
        v-model="email"
        type="email"
        required
        class="form-control"
        placeholder="name@example.com"
      />
    </div>

    <div class="mb-4">
      <label class="form-label fw-medium">รหัสผ่าน</label>
      <input
        v-model="password"
        type="password"
        required
        class="form-control"
        placeholder="••••••••"
      />
    </div>

    <button
      type="submit"
      :disabled="loading"
      class="btn btn-primary w-100 py-2 fw-medium"
    >
      <span
        v-if="loading"
        class="spinner-border spinner-border-sm me-2"
        role="status"
      ></span>
      {{ loading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ' }}
    </button>
  </form>
</template>