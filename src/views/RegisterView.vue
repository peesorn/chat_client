
<script setup>
import { reactive, ref } from "vue";
import { userApi } from "../api/user";

const form = reactive({
  username: "",
  displayName: "",
  email: "",
  password: "",
  avatar: "",
  gender: "",
});

const loading = ref(false);
const errorMessage = ref("");
const successMessage = ref("");

const handleRegister = async () => {
  errorMessage.value = "";
  successMessage.value = "";

  if (
    !form.username ||
    !form.displayName ||
    !form.email ||
    !form.password ||
    !form.gender
  ) {
    errorMessage.value = "กรุณากรอกข้อมูลที่จำเป็นให้ครบ";
    return;
  }

  try {
    loading.value = true;

    await userApi.register(form);

    successMessage.value = "สมัครสมาชิกสำเร็จ";

    Object.assign(form, {
      username: "",
      displayName: "",
      email: "",
      password: "",
      avatar: "",
      gender: "",
    });
  } catch (error) {
    errorMessage.value =
      error.response?.data?.error ||
      error.response?.data?.message ||
      "สมัครสมาชิกไม่สำเร็จ กรุณาลองใหม่";
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <div>
    <div class="text-center mb-4">
      <h2 class="h4 fw-semibold text-body mb-1">Create Account</h2>
      <p class="text-body-secondary small mb-0">
        สมัครสมาชิกเพื่อเริ่มต้นใช้งาน
      </p>
    </div>

    <form @submit.prevent="handleRegister">
      <!-- Username -->
      <div class="mb-3">
        <label class="form-label text-body small fw-medium">Username</label>
        <input
          v-model="form.username"
          type="text"
          class="form-control bg-body"
          placeholder="Enter username"
          required
        />
      </div>

      <!-- Display Name -->
      <div class="mb-3">
        <label class="form-label text-body small fw-medium">Display Name</label>
        <input
          v-model="form.displayName"
          type="text"
          class="form-control bg-body"
          placeholder="Enter display name"
          required
        />
      </div>

      <!-- Email -->
      <div class="mb-3">
        <label class="form-label text-body small fw-medium">Email</label>
        <input
          v-model="form.email"
          type="email"
          class="form-control bg-body"
          placeholder="example@email.com"
          required
        />
      </div>

      <!-- Password -->
      <div class="mb-3">
        <label class="form-label text-body small fw-medium">Password</label>
        <input
          v-model="form.password"
          type="password"
          class="form-control bg-body"
          placeholder="Enter password"
          minlength="8"
          required
        />
      </div>

      <!-- Avatar -->
      <div class="mb-3">
        <label class="form-label text-body small fw-medium">
          Avatar URL
        </label>
        <input
          v-model="form.avatar"
          type="url"
          class="form-control bg-body"
          placeholder="https://example.com/avatar.png"
        />
        <small class="text-body-secondary">
          สามารถเว้นว่างไว้ได้
        </small>
      </div>

      <!-- Gender -->
      <div class="mb-4">
        <label class="form-label text-body small fw-medium">Gender</label>
        <select
          v-model="form.gender"
          class="form-select bg-body"
          required
        >
          <option value="" disabled>Select gender</option>
          <option value="male">Male</option>
          <option value="female">Female</option>
        </select>
      </div>

      <!-- Error -->
      <div v-if="errorMessage" class="alert alert-danger py-2 small">
        {{ errorMessage }}
      </div>

      <!-- Success -->
      <div v-if="successMessage" class="alert alert-success py-2 small">
        {{ successMessage }}
      </div>

      <!-- Submit -->
      <button
        type="submit"
        class="btn btn-primary w-100 py-2"
        :disabled="loading"
      >
        <span
          v-if="loading"
          class="spinner-border spinner-border-sm me-2"
        ></span>
        {{ loading ? "กำลังสมัครสมาชิก..." : "Register" }}
      </button>
    </form>

    <div class="text-center mt-4">
      <span class="text-body-secondary small">
        มีบัญชีอยู่แล้ว?
      </span>
      <router-link
        to="/login"
        class="text-primary small text-decoration-none fw-semibold ms-1"
      >
        Login
      </router-link>
    </div>
  </div>
</template>

<style scoped>
.form-control,
.form-select {
  padding: 10px 12px;
  border-color: var(--bs-border-color);
}

.form-control:focus,
.form-select:focus {
  box-shadow: none;
  border-color: var(--bs-primary);
}
</style>
