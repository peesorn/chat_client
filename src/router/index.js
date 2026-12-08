import { createRouter, createWebHistory } from "vue-router";
import { useAuthStore } from "../stores/auth";
import AuthLayout from "../layouts/AuthLayout.vue";
import MainLayout from "../layouts/MainLayout.vue";
import LoginView from "../views/LoginView.vue";
import ChatView from "../views/ChatView.vue";
import AddFriendView from "../views/AddFriendView.vue";
import RegisterView from "../views/RegisterView.vue";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: "/",
      component: MainLayout,
      meta: { requiresAuth: true },
      children: [
        { path: "", name: "chat", component: ChatView },
        { path: "friends/add", name: "add-friend", component: AddFriendView },
      ],
    },
    {
      path: "/",
      component: AuthLayout,
      meta: { guestOnly: true },
      children: [
        { path: "login", name: "login", component: LoginView },
        { path: "/register", name: "register", component: RegisterView },
      ],
    },
    
  ],
});

router.beforeEach(async (to) => {
  const authStore = useAuthStore();
  if (!authStore.initialized) {
    await authStore.initAuth();
  }

  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    return { name: "login" };
  }
  if (to.meta.guestOnly && authStore.isAuthenticated) {
    return { name: "chat" };
  }
});

export default router;
