<template>
  <div class="min-vh-100 d-flex align-items-center justify-content-center bg-body px-3">
    <div
      class="card bg-body-tertiary border border-secondary-subtle shadow rounded-4 w-100"
      style="max-width: 420px;"
    >
      <div class="card-body p-4 p-md-5">
        <div class="text-center mb-4">
          <h1 class="h3 fw-semibold text-body mb-1">Chat Go</h1>
          <p class="text-body-secondary small mb-0">เข้าสู่ระบบเพื่อเริ่มการสนทนา</p>
        </div>
        <router-view />
      </div>
    </div>
  </div>
</template>