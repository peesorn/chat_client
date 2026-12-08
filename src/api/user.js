
import api from "./axios";

export const userApi = {
  async register(formData) {
    const res = await api.post("/users/register", {
      username: formData.username,
      display_name: formData.displayName,
      email: formData.email,
      password: formData.password,
      avatar: formData.avatar,
      gender: formData.gender,
    });

    return res.data?.data ?? res.data;
  },
};
