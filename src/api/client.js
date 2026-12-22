const DEFAULT_API_BASE_URL = "/api/v1";
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
const API_ORIGIN = /^https?:\/\//i.test(API_BASE_URL)
  ? new URL(API_BASE_URL).origin
  : typeof window !== "undefined"
    ? window.location.origin
    : "http://localhost";

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === "function" ? handler : null;
}

function resolveApiAssetUrl(value) {
  if (!value || typeof value !== "string") {
    return value;
  }

  if (/^https?:\/\//i.test(value)) {
    return value;
  }

  return new URL(value, API_ORIGIN).toString();
}

function normalizeProvider(provider) {
  if (!provider || typeof provider !== "object") {
    return provider;
  }

  return {
    ...provider,
    photo_urls: Array.isArray(provider.photo_urls)
      ? provider.photo_urls.map((photoUrl) => resolveApiAssetUrl(photoUrl))
      : provider.photo_urls,
  };
}

function normalizeProviderPhoto(photo) {
  if (!photo || typeof photo !== "object") {
    return photo;
  }

  return {
    ...photo,
    photo_url: resolveApiAssetUrl(photo.photo_url),
  };
}

function formatErrorDetail(detail) {
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }

  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (typeof item === "string") {
          return item;
        }
        if (item && typeof item === "object") {
          const field = Array.isArray(item.loc)
            ? item.loc.filter((part) => part !== "body").join(".")
            : "";
          const msg = item.msg || "Invalid value";
          return field ? `${field}: ${msg}` : msg;
        }
        return "";
      })
      .filter(Boolean);
    if (messages.length > 0) {
      return messages.join("; ");
    }
  }

  return "Request failed";
}

async function parseResponse(response, { hadToken = false } = {}) {
  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }

  if (!response.ok) {
    if (response.status === 401 && hadToken && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new Error(formatErrorDetail(data?.detail));
  }

  return data;
}

export async function apiRequest(path, { method = "GET", token, body } = {}) {
  const headers = {};
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;

  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
    cache: "no-store",
  });

  return parseResponse(response, { hadToken: Boolean(token) });
}

export async function loginUser(email, password) {
  return apiRequest("/auth/login", {
    method: "POST",
    body: { email, password },
  });
}

export async function requestPasswordResetOtp(payload) {
  return apiRequest("/auth/password-reset/request-otp", {
    method: "POST",
    body: payload,
  });
}

export async function confirmPasswordResetOtp(payload) {
  return apiRequest("/auth/password-reset/confirm", {
    method: "POST",
    body: payload,
  });
}

export async function registerUser(payload) {
  return apiRequest("/auth/register", {
    method: "POST",
    body: payload,
  });
}

export async function updateUserLocation(token, payload) {
  return apiRequest("/users/profile/location", {
    method: "PUT",
    token,
    body: payload,
  });
}

export async function listProviders(
  token,
  city,
  dietMode,
  customerLocation,
  filters = {},
) {
  const params = new URLSearchParams();

  if (city) {
    params.set("city", city);
  }

  if (dietMode === "veg" || dietMode === "nonveg") {
    params.set("diet_mode", dietMode);
  }

  if (customerLocation?.latitude != null && customerLocation?.longitude != null) {
    params.set("customer_latitude", customerLocation.latitude);
    params.set("customer_longitude", customerLocation.longitude);
  }

  if (filters?.maxWeeklyPrice) {
    params.set("max_weekly_price", filters.maxWeeklyPrice);
  }

  if (filters?.minRating) {
    params.set("min_rating", filters.minRating);
  }

  if (filters?.sortBy) {
    params.set("sort_by", filters.sortBy);
  }

  if (filters?.favoritesOnly) {
    params.set("favorites_only", "true");
  }

  const query = params.toString() ? `?${params.toString()}` : "";
  const data = await apiRequest(`/providers${query}`, { token });
  return Array.isArray(data) ? data.map(normalizeProvider) : [];
}

export async function addFavoriteProvider(token, providerId) {
  return apiRequest(`/providers/${providerId}/favorite`, {
    method: "POST",
    token,
  });
}

export async function removeFavoriteProvider(token, providerId) {
  return apiRequest(`/providers/${providerId}/favorite`, {
    method: "DELETE",
    token,
  });
}

export async function getProviderMenu(token, providerId) {
  return apiRequest(`/menu/provider/${providerId}`, { token });
}

export async function getProviderOrders(token, providerId) {
  const query = providerId ? `?provider_id=${providerId}` : "";
  return apiRequest(`/orders/provider${query}`, { token });
}

export async function getProviderSubscriptions(token, providerId) {
  const query = providerId ? `?provider_id=${providerId}` : "";
  return apiRequest(`/subscriptions/provider${query}`, { token });
}

export async function getProviderFeedback(token, providerId) {
  const query = providerId ? `?provider_id=${providerId}` : "";
  return apiRequest(`/feedback/provider${query}`, { token });
}

export async function getMySubscriptions(token) {
  return apiRequest("/subscriptions/me", { token });
}

export async function getMySubscriptionMeals(token, subscriptionId) {
  const query = subscriptionId ? `?subscription_id=${subscriptionId}` : "";
  return apiRequest(`/subscriptions/meals/me${query}`, { token });
}

export async function deleteSubscription(token, subscriptionId) {
  return apiRequest(`/subscriptions/${subscriptionId}`, {
    method: "DELETE",
    token,
  });
}

export async function createSubscriptionCheckout(token, payload) {
  return apiRequest("/subscriptions/checkout", {
    method: "POST",
    token,
    body: payload,
  });
}

export async function cancelSubscriptionMeals(token, payload) {
  return apiRequest("/subscriptions/meals/cancel", {
    method: "POST",
    token,
    body: payload,
  });
}

export async function pauseSubscription(token, subscriptionId, payload) {
  return apiRequest(`/subscriptions/${subscriptionId}/pause`, {
    method: "POST",
    token,
    body: payload,
  });
}

export async function resumeSubscription(token, subscriptionId, payload = {}) {
  return apiRequest(`/subscriptions/${subscriptionId}/resume`, {
    method: "POST",
    token,
    body: payload,
  });
}

export async function getProviderDispatch(token, serviceDate) {
  const query = serviceDate ? `?service_date=${encodeURIComponent(serviceDate)}` : "";
  return apiRequest(`/providers/dispatch${query}`, { token });
}

export async function updateDispatchStatus(token, mealId, deliveryStatus) {
  return apiRequest(`/providers/dispatch/${mealId}`, {
    method: "PATCH",
    token,
    body: { delivery_status: deliveryStatus },
  });
}

export async function bulkUpdateDispatchStatus(token, payload) {
  return apiRequest("/providers/dispatch/bulk", {
    method: "PATCH",
    token,
    body: payload,
  });
}

export async function getNotifications(token, limit = 20, offset = 0) {
  return apiRequest(`/notifications?limit=${limit}&offset=${offset}`, { token });
}

export async function markNotificationRead(token, notificationId) {
  return apiRequest(`/notifications/${notificationId}/read`, {
    method: "POST",
    token,
  });
}

export async function markAllNotificationsRead(token) {
  return apiRequest("/notifications/read-all", {
    method: "POST",
    token,
  });
}

export async function submitFeedback(token, payload) {
  return apiRequest("/feedback/submit", {
    method: "POST",
    token,
    body: payload,
  });
}

export async function getWallet(token) {
  return apiRequest("/users/wallet", { token });
}

export async function changePassword(token, payload) {
  return apiRequest("/users/password", {
    method: "PUT",
    token,
    body: payload,
  });
}

export async function uploadMenuDish(token, payload) {
  return apiRequest("/menu/upload", {
    method: "POST",
    token,
    body: payload,
  });
}

export async function getMyMenu(token) {
  return apiRequest("/menu/me", {
    token,
  });
}

export async function deleteMenuDish(token, dishId) {
  return apiRequest(`/menu/${dishId}`, {
    method: "DELETE",
    token,
  });
}

export async function updateProviderLocation(token, payload) {
  return apiRequest("/providers/profile/location", {
    method: "PUT",
    token,
    body: payload,
  });
}

export async function createPayment(token, payload) {
  return apiRequest("/payments/create", {
    method: "POST",
    token,
    body: payload,
  });
}

export async function verifyPayment(token, payload) {
  return apiRequest("/payments/verify", {
    method: "POST",
    token,
    body: payload,
  });
}

export async function getProviderPhotos(token) {
  const data = await apiRequest("/providers/photos", { token });
  return Array.isArray(data) ? data.map(normalizeProviderPhoto) : [];
}

export async function uploadProviderPhotos(token, files) {
  const formData = new FormData();
  files.forEach((file) => {
    formData.append("files", file);
  });
  const data = await apiRequest("/providers/photos", {
    method: "POST",
    token,
    body: formData,
  });
  return Array.isArray(data) ? data.map(normalizeProviderPhoto) : [];
}

export async function deleteProviderPhoto(token, photoId) {
  return apiRequest(`/providers/photos/${photoId}`, {
    method: "DELETE",
    token,
  });
}

export async function listPublicTopProviders(limit = 5, dietMode) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (dietMode === "veg") params.set("diet_mode", "veg");
  const data = await apiRequest(`/providers/public/top?${params}`);
  return Array.isArray(data) ? data.map(normalizeProvider) : [];
}

export async function getPublicProvider(providerId) {
  return normalizeProvider(await apiRequest(`/providers/public/${providerId}`));
}

export async function getPublicProviderMenu(providerId) {
  return apiRequest(`/menu/public/provider/${providerId}`);
}

export async function getPublicProviderFeedback(providerId) {
  return apiRequest(`/feedback/public/provider?provider_id=${providerId}`);
}
