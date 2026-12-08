import { defineStore } from 'pinia'
import api from '../api/axios'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    accessToken: null,
    user: null,
    initialized: false,
  }),

  getters: {
    isAuthenticated: (state) => Boolean(state.accessToken),
  },

  actions: {
    setAccessToken(token) {
      this.accessToken = token
    },

    async login(email, password) {
      const { data } = await api.post('/auth/login', { email, password })
      this.accessToken = data.access_token
      await this.fetchMe()
    },

    async fetchMe() {
      const { data } = await api.get('/users/me')
      this.user = data?.data ?? data
    },

    // เรียกครั้งเดียวตอนเปิดเว็บ/กด F5 เพื่อขอ Access Token ใหม่จาก HttpOnly Cookie
    async initAuth() {
      if (this.initialized) return
      try {
        const { data } = await api.post('/auth/refresh')
        this.accessToken = data.access_token
        await this.fetchMe()
      } catch {
        this.clearAuth()
      } finally {
        this.initialized = true
      }
    },

    async logout() {
      try {
        await api.post('/auth/logout')
      } finally {
        this.clearAuth()
      }
    },

    clearAuth() {
      this.accessToken = null
      this.user = null
    },
  },
})