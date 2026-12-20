import { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiRequest,
  cancelSubscriptionMeals,
  createPayment,
  createSubscriptionCheckout,
  deleteSubscription,
  getMySubscriptionMeals,
  getMySubscriptions,
  getWallet,
  pauseSubscription,
  resumeSubscription,
  submitFeedback,
  verifyPayment,
} from "../../api/client";
import StarRating from "../common/StarRating";
import "./CustomerDashboard.css";

function parseLocalDate(value) {
  if (!value || typeof value !== "string") {
    return null;
  }
  const datePart = value.split("T")[0];
  const [year, month, day] = datePart.split("-").map(Number);
  if (!year || !month || !day) {
    return null;
  }
  return new Date(year, month - 1, day);
}

function formatDate(value) {
  if (!value) {
    return "-";
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = parseLocalDate(value);
    return parsed ? parsed.toLocaleDateString() : value;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleDateString();
}

function formatMealLabel(value) {
  const labels = {
    breakfast: "Breakfast",
    lunch: "Lunch",
    dinner: "Dinner",
    snacks: "Snacks",
  };

  return labels[String(value || "").toLowerCase()] || String(value || "Meal");
}

function getMealItems(meal) {
  const rawItems =
    meal?.dishes ||
    meal?.items ||
    meal?.menu_items ||
    meal?.delivered_items ||
    meal?.meal_items ||
    meal?.dish_names;

  if (Array.isArray(rawItems)) {
    return rawItems.filter(Boolean);
  }

  if (typeof rawItems === "string" && rawItems.trim()) {
    return rawItems
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }

  if (meal?.item_name) {
    return [meal.item_name];
  }

  return [];
}

function toDateValue(value) {
  return parseLocalDate(value);
}

function formatInputDate(value) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function asText(value, fallback = "-") {
  if (value == null || value === "") {
    return fallback;
  }

  return typeof value === "string" ? value : String(value);
}

function CustomerDashboard({ auth, refreshKey = 0 }) {
  const MEAL_SCHEDULE_PAGE_SIZE = 3;
  const [profile, setProfile] = useState(null);
  const [wallet, setWallet] = useState({ balance: 0, transactions: [] });
  const [subscriptions, setSubscriptions] = useState([]);
  const [meals, setMeals] = useState([]);
  const [feedbackDrafts, setFeedbackDrafts] = useState({});
  const [submittingFeedbackFor, setSubmittingFeedbackFor] = useState(null);
  const [cancellingMeals, setCancellingMeals] = useState([]);
  const [selectedMealIds, setSelectedMealIds] = useState([]);
  const [bulkSkipping, setBulkSkipping] = useState(false);
  const [deletingSubscriptionId, setDeletingSubscriptionId] = useState(null);
  const [renewingSubscriptionId, setRenewingSubscriptionId] = useState(null);
  const [resumingSubscriptionId, setResumingSubscriptionId] = useState(null);
  const [pauseTargetSub, setPauseTargetSub] = useState(null);
  const [pauseForm, setPauseForm] = useState({ pauseStart: "", pauseEnd: "", reason: "" });
  const [pausingSubscription, setPausingSubscription] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const [mealSchedulePageBySubscription, setMealSchedulePageBySubscription] =
    useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState("");

  const fetchData = useCallback(async ({ silent = false } = {}) => {
    if (!auth?.token) {
      setLoading(false);
      return;
    }

    try {
      if (!silent) {
        setLoading(true);
      }
      setError(null);

      const [profileResponse, walletResponse, subsResponse, mealsResponse] =
        await Promise.all([
          apiRequest("/users/profile", { token: auth?.token }),
          getWallet(auth?.token),
          getMySubscriptions(auth?.token),
          getMySubscriptionMeals(auth?.token),
        ]);

      setProfile(profileResponse);
      setWallet(walletResponse || { balance: 0, transactions: [] });
      setSubscriptions(Array.isArray(subsResponse) ? subsResponse : []);
      const nextMeals = Array.isArray(mealsResponse) ? mealsResponse : [];
      setMeals(nextMeals);
      const cancellableSet = new Set(
        nextMeals.filter((meal) => meal.is_cancellable).map((meal) => meal.subscription_meal_id),
      );
      setSelectedMealIds((current) => current.filter((id) => cancellableSet.has(id)));
      setFeedbackDrafts((current) => {
        const next = { ...current };
        (Array.isArray(subsResponse) ? subsResponse : []).forEach((sub) => {
          next[sub.subscription_id] = next[sub.subscription_id] || {
            rating: String(sub.latest_feedback_rating ?? 5),
            comment: sub.latest_feedback_comment || "",
          };
        });
        return next;
      });
    } catch (err) {
      if (!silent) {
        setError(err.message || "Failed to load dashboard");
      }
      console.error("Customer dashboard error:", err);
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [auth?.token]);

  useEffect(() => {
    fetchData();
  }, [fetchData, refreshKey]);

  useEffect(() => {
    if (!auth?.token) {
      return undefined;
    }
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchData({ silent: true });
      }
    }, 45000);
    return () => window.clearInterval(intervalId);
  }, [auth?.token, fetchData]);

  const activeSubscriptions = useMemo(
    () => subscriptions.filter((sub) => sub.status === "active"),
    [subscriptions],
  );
  const inactiveSubscriptions = useMemo(
    () => subscriptions.filter((sub) => sub.status !== "active"),
    [subscriptions],
  );

  const mealsBySubscription = useMemo(() => {
    return meals.reduce((acc, meal) => {
      if (!acc[meal.subscription_id]) {
        acc[meal.subscription_id] = [];
      }
      acc[meal.subscription_id].push(meal);
      return acc;
    }, {});
  }, [meals]);

  const mealScheduleBySubscription = useMemo(() => {
    return activeSubscriptions
      .map((sub) => {
        const groupedByDate = (mealsBySubscription[sub.subscription_id] || [])
          .filter(
            (meal) =>
              meal.status === "scheduled" ||
              meal.status === "cancelled" ||
              meal.status === "consumed",
          )
          .reduce((acc, meal) => {
            const dateKey = meal.service_date || "unknown-date";
            if (!acc[dateKey]) {
              acc[dateKey] = [];
            }
            acc[dateKey].push(meal);
            return acc;
          }, {});

        const dates = Object.entries(groupedByDate)
          .sort(
            ([leftDate], [rightDate]) =>
              (parseLocalDate(leftDate)?.getTime() || 0) -
              (parseLocalDate(rightDate)?.getTime() || 0),
          )
          .map(([dateKey, dayMeals]) => ({
            dateKey,
            meals: ["breakfast", "lunch", "dinner"].map((mealType) => {
              const meal = dayMeals.find(
                (item) =>
                  String(item.meal_type || "").toLowerCase() === mealType,
              );
              return {
                mealType,
                meal,
                items: meal ? getMealItems(meal) : [],
              };
            }),
          }));

        return {
          subscription: sub,
          dates,
        };
      })
      .filter((entry) => entry.dates.length > 0);
  }, [activeSubscriptions, mealsBySubscription]);

  useEffect(() => {
    setMealSchedulePageBySubscription((current) => {
      const next = {};
      mealScheduleBySubscription.forEach(({ subscription, dates }) => {
        const pageCount = Math.max(
          1,
          Math.ceil(dates.length / MEAL_SCHEDULE_PAGE_SIZE),
        );
        next[subscription.subscription_id] = Math.min(
          current[subscription.subscription_id] || 0,
          pageCount - 1,
        );
      });

      const currentKeys = Object.keys(current);
      const nextKeys = Object.keys(next);
      if (
        currentKeys.length === nextKeys.length &&
        nextKeys.every((key) => current[key] === next[key])
      ) {
        return current;
      }

      return next;
    });
  }, [mealScheduleBySubscription]);

  const today = useMemo(() => {
    const value = new Date();
    value.setHours(0, 0, 0, 0);
    return value;
  }, []);

  const hasSubscriptionEnded = useCallback(
    (subscription) => {
      const endDate = toDateValue(subscription?.end_date);
      return Boolean(endDate && endDate < today);
    },
    [today],
  );

  const getRenewStartDate = useCallback(
    (subscription) => {
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);

      if (subscription?.status === "cancelled") {
        return formatInputDate(tomorrow);
      }

      const nextDayAfterEnd =
        toDateValue(subscription?.end_date) || new Date(today);
      nextDayAfterEnd.setDate(nextDayAfterEnd.getDate() + 1);

      return formatInputDate(
        nextDayAfterEnd > tomorrow ? nextDayAfterEnd : tomorrow,
      );
    },
    [today],
  );

  const handleMealCancel = async (subscriptionMealId) => {
    try {
      setActionError("");
      setActionNotice("");
      setCancellingMeals((current) => [...current, subscriptionMealId]);
      const result = await cancelSubscriptionMeals(auth?.token, {
        subscription_meal_ids: [subscriptionMealId],
      });
      setActionNotice(`Meal skipped. ₹${Number(result?.credited_amount || 0).toFixed(2)} credited to wallet.`);
      await fetchData({ silent: true });
    } catch (err) {
      setActionError(err.message || "Failed to cancel meal");
      await fetchData({ silent: true });
    } finally {
      setCancellingMeals((current) =>
        current.filter((id) => id !== subscriptionMealId),
      );
    }
  };

  const selectedMealsSummary = useMemo(() => {
    const selectedSet = new Set(selectedMealIds);
    const matching = meals.filter(
      (meal) => selectedSet.has(meal.subscription_meal_id) && meal.is_cancellable,
    );
    const totalCredit = matching.reduce(
      (sum, meal) => sum + Number(meal.unit_price || 0),
      0,
    );
    return { count: matching.length, totalCredit };
  }, [meals, selectedMealIds]);

  const toggleMealSelection = (mealId) => {
    setSelectedMealIds((current) =>
      current.includes(mealId)
        ? current.filter((id) => id !== mealId)
        : [...current, mealId],
    );
  };

  const toggleDaySelection = (dayMeals) => {
    const cancellableIds = dayMeals
      .map((entry) => entry.meal)
      .filter((meal) => meal?.is_cancellable)
      .map((meal) => meal.subscription_meal_id);
    if (cancellableIds.length === 0) {
      return;
    }
    const allSelected = cancellableIds.every((id) => selectedMealIds.includes(id));
    setSelectedMealIds((current) => {
      if (allSelected) {
        return current.filter((id) => !cancellableIds.includes(id));
      }
      return Array.from(new Set([...current, ...cancellableIds]));
    });
  };

  const handleBulkSkip = async () => {
    if (selectedMealIds.length === 0) {
      return;
    }
    try {
      setBulkSkipping(true);
      setActionError("");
      setActionNotice("");
      const result = await cancelSubscriptionMeals(auth?.token, {
        subscription_meal_ids: selectedMealIds,
      });
      setSelectedMealIds([]);
      setActionNotice(
        `Skipped ${result?.cancelled_meals?.length || selectedMealIds.length} meal(s). ₹${Number(result?.credited_amount || 0).toFixed(2)} credited to wallet.`,
      );
      await fetchData({ silent: true });
    } catch (err) {
      setActionError(err.message || "Could not skip selected meals.");
      await fetchData({ silent: true });
    } finally {
      setBulkSkipping(false);
    }
  };

  const openPauseModal = (subscription) => {
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const defaultStart = formatInputDate(tomorrow);
    setPauseTargetSub(subscription);
    setPauseForm({
      pauseStart:
        subscription.start_date > defaultStart ? subscription.start_date : defaultStart,
      pauseEnd: "",
      reason: "",
    });
    setActionError("");
  };

  const handlePauseSubmit = async (event) => {
    event.preventDefault();
    if (!pauseTargetSub) {
      return;
    }
    try {
      setPausingSubscription(true);
      setActionError("");
      setActionNotice("");
      const result = await pauseSubscription(
        auth?.token,
        pauseTargetSub.subscription_id,
        {
          pause_start: pauseForm.pauseStart,
          pause_end: pauseForm.pauseEnd || null,
          reason: pauseForm.reason.trim() || null,
        },
      );
      setPauseTargetSub(null);
      setActionNotice(
        `Subscription paused (${result.paused_meals_count} upcoming meals frozen). Resume anytime to reschedule them.`,
      );
      await fetchData({ silent: true });
    } catch (err) {
      setActionError(err.message || "Failed to pause subscription");
    } finally {
      setPausingSubscription(false);
    }
  };

  const handleResumeSubscription = async (subscription) => {
    try {
      setResumingSubscriptionId(subscription.subscription_id);
      setActionError("");
      setActionNotice("");
      const result = await resumeSubscription(
        auth?.token,
        subscription.subscription_id,
        {},
      );
      setActionNotice(
        `Subscription resumed! ${result.resumed_meals_count} meal(s) rescheduled through ${formatDate(result.new_end_date)}.`,
      );
      await fetchData({ silent: true });
    } catch (err) {
      setActionError(err.message || "Failed to resume subscription");
    } finally {
      setResumingSubscriptionId(null);
    }
  };

  const handleSubscriptionDelete = async (subscription) => {
    const confirmed = window.confirm(
      `Cancel the ${subscription.plan_type} subscription for ${subscription.customer_name}?`,
    );

    if (!confirmed) {
      return;
    }

    try {
      setDeletingSubscriptionId(subscription.subscription_id);
      setActionError("");
      await deleteSubscription(auth?.token, subscription.subscription_id);
      await fetchData();
    } catch (err) {
      setActionError(err.message || "Failed to cancel subscription");
    } finally {
      setDeletingSubscriptionId(null);
    }
  };

  const handleRenewSubscription = async (subscription) => {
    try {
      setRenewingSubscriptionId(subscription.subscription_id);
      setActionError("");

      const checkout = await createSubscriptionCheckout(auth?.token, {
        provider_id: subscription.provider_id,
        plan_type: subscription.plan_type,
        start_date: getRenewStartDate(subscription),
      });

      const paymentIntent = await createPayment(auth?.token, {
        order_id: checkout.order_id,
        payment_gateway: "tfd_direct",
      });

      await verifyPayment(auth?.token, {
        order_id: checkout.order_id,
        amount: paymentIntent.amount,
        status: "paid",
        transaction_id: paymentIntent.transaction_id,
        payment_gateway: "tfd_direct",
      });

      await fetchData();
    } catch (err) {
      setActionError(err.message || "Failed to renew subscription");
    } finally {
      setRenewingSubscriptionId(null);
    }
  };

  const handleFeedbackSubmit = async (subscription) => {
    const draft = feedbackDrafts[subscription.subscription_id];
    if (!draft?.rating) {
      return;
    }

    try {
      setActionError("");
      setSubmittingFeedbackFor(subscription.subscription_id);
      await submitFeedback(auth?.token, {
        provider_id: subscription.provider_id,
        rating: Number(draft.rating),
        comment: draft.comment?.trim() || null,
      });
      await fetchData();
    } catch (err) {
      setActionError(err.message || "Failed to submit feedback");
    } finally {
      setSubmittingFeedbackFor(null);
    }
  };

  if (loading) {
    return (
      <div className="customer-dashboard">
        <div className="loading-message">Loading your dashboard...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="customer-dashboard">
        <div className="error-message">
          <span>Error: {error}</span>
          <button type="button" className="btn ghost" style={{ marginLeft: "12px" }} onClick={fetchData}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="customer-dashboard">
        <div className="error-message">No profile found</div>
      </div>
    );
  }

  return (
    <div className="customer-dashboard">
      <div className="dashboard-container">
        <div className="dashboard-header">
          <h1>
            <span className="reveal-text">Welcome: {profile.name}</span>
          </h1>
        </div>

        {actionError && (
          <div className="error-message" role="alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "16px" }}>
            <span>{actionError}</span>
            <button type="button" className="btn ghost" onClick={() => setActionError("")}>
              Dismiss
            </button>
          </div>
        )}

        {actionNotice && (
          <div className="notice-banner" role="status">
            <span>{actionNotice}</span>
            <button type="button" className="btn ghost" onClick={() => setActionNotice("")}>
              Dismiss
            </button>
          </div>
        )}

        <div className="customer-info-card">
          <div className="info-section">
            <h3>Profile Information</h3>
            <div className="info-grid">
              <div className="info-item">
                <label>Name</label>
                <p>{profile.name}</p>
              </div>
              <div className="info-item">
                <label>Email</label>
                <p>{profile.email}</p>
              </div>
              <div className="info-item">
                <label>Phone</label>
                <p>{profile.phone || "Not provided"}</p>
              </div>
              <div className="info-item">
                <label>Location</label>
                <p>{profile.location || "Not provided"}</p>
              </div>
 
            </div>
          </div>
        </div>

        <div className="subscriptions-summary">
          <div className="summary-card summary-card--combined">
            <div className="summary-label"><h2>Don't wanna eat?</h2></div>
            <div className="summary-copy">Cancel your meal and discount when you renew your service</div>
          </div>
          <div className="summary-card summary-card--wallet">
            <div className="summary-number">
              ₹{Number(wallet.balance || 0).toFixed(2)}
            </div>
            <div className="summary-label">Wallet Balance</div>
            <div className="summary-desc">Auto-applied to your next order</div>
          </div>
        </div>

        <div className="subscriptions-section">
          <h2>Upcoming Meal Schedule</h2>
          {mealScheduleBySubscription.length === 0 ? (
            <div className="empty-state">
              <p>No generated meals yet.</p>
              <p className="hint">
                Your next breakfast, lunch, and dinner will appear here once the
                schedule is generated.
              </p>
            </div>
          ) : (
            <div className="meal-schedule-grid">
              {mealScheduleBySubscription.map(({ subscription, dates }) =>
                (() => {
                  const currentPage =
                    mealSchedulePageBySubscription[
                      subscription.subscription_id
                    ] || 0;
                  const pageCount = Math.max(
                    1,
                    Math.ceil(dates.length / MEAL_SCHEDULE_PAGE_SIZE),
                  );
                  const visibleDates = dates.slice(
                    currentPage * MEAL_SCHEDULE_PAGE_SIZE,
                    currentPage * MEAL_SCHEDULE_PAGE_SIZE +
                      MEAL_SCHEDULE_PAGE_SIZE,
                  );
                  const hasPreviousDates = currentPage > 0;
                  const hasNextDates = currentPage < pageCount - 1;

                  return (
                    <div
                      key={subscription.subscription_id}
                      className="meal-schedule-card"
                    >
                      <div className="meal-schedule-card__header">
                        <div>
                          <p className="meal-schedule-card__eyebrow">
                            Current Plan
                          </p>
                          <h3>{asText(subscription.customer_name)}</h3>
                        </div>
                        <span className="meal-schedule-card__meta">
                          {asText(subscription.plan_type, "").toUpperCase()}
                        </span>
                      </div>
                      <div className="meal-timeline">
                        <button
                          type="button"
                          className={`meal-timeline__pager meal-timeline__pager--side${!hasPreviousDates ? " is-disabled" : ""}`}
                          onClick={() =>
                            setMealSchedulePageBySubscription((current) => ({
                              ...current,
                              [subscription.subscription_id]: Math.max(
                                0,
                                currentPage - 1,
                              ),
                            }))
                          }
                          disabled={!hasPreviousDates}
                        >
                          <span className="meal-timeline__pager-eyebrow">
                            Previous
                          </span>
                          <strong>Back 3</strong>
                          <span className="meal-timeline__pager-copy">
                            {hasPreviousDates
                              ? "Go to the previous set of dates."
                              : "You are already on the current set."}
                          </span>
                        </button>
                        {visibleDates.map((day) => {
                          const dayCancellableIds = day.meals
                            .map((entry) => entry.meal)
                            .filter((meal) => meal?.is_cancellable)
                            .map((meal) => meal.subscription_meal_id);
                          const dayAllSelected =
                            dayCancellableIds.length > 0 &&
                            dayCancellableIds.every((id) => selectedMealIds.includes(id));

                          return (
                          <div
                            key={`${subscription.subscription_id}-${day.dateKey}`}
                            className="meal-day-card"
                          >
                            <div className="meal-day-card__header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                              <div>
                                <p className="meal-day-card__eyebrow">
                                  Delivery Date
                                </p>
                                <h4>{formatDate(day.dateKey)}</h4>
                              </div>
                              {dayCancellableIds.length > 0 && (
                                <button
                                  type="button"
                                  className="day-skip-btn"
                                  onClick={() => toggleDaySelection(day.meals)}
                                >
                                  {dayAllSelected ? "Unselect Day" : "Skip Full Day"}
                                </button>
                              )}
                            </div>
                            <div className="meal-day-card__slots">
                              {day.meals.map(({ mealType, meal, items }) => {
                                const deliveryStatus = meal?.delivery_status || "scheduled";
                                const showDeliveryBadge =
                                  meal &&
                                  (meal.status === "scheduled" || meal.status === "consumed") &&
                                  deliveryStatus !== "scheduled";
                                const isChecked =
                                  meal?.is_cancellable &&
                                  selectedMealIds.includes(meal.subscription_meal_id);

                                return (
                                <div
                                  key={`${day.dateKey}-${mealType}`}
                                  className={`meal-slot${meal ? ` is-${meal.status}` : " is-empty"}`}
                                >
                                  <div className="meal-slot__top">
                                    <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
                                      {meal?.is_cancellable && (
                                        <input
                                          type="checkbox"
                                          checked={Boolean(isChecked)}
                                          onChange={() => toggleMealSelection(meal.subscription_meal_id)}
                                          aria-label={`Select ${formatMealLabel(mealType)} on ${formatDate(day.dateKey)}`}
                                          style={{ marginTop: "4px" }}
                                        />
                                      )}
                                      <div>
                                        <strong>
                                          {formatMealLabel(mealType)}
                                        </strong>
                                        {showDeliveryBadge && (
                                          <span className={`delivery-pill delivery-pill--${deliveryStatus}`}>
                                            {deliveryStatus.replace(/_/g, " ")}
                                          </span>
                                        )}
                                        <p>
                                          {items.length > 0
                                            ? items.join(", ")
                                            : meal
                                              ? "Menu details will be shared soon."
                                              : "Not scheduled for this day."}
                                        </p>
                                      </div>
                                    </div>
                                    {meal ? (
                                      meal.is_cancellable ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleMealCancel(
                                              meal.subscription_meal_id,
                                            )
                                          }
                                          disabled={cancellingMeals.includes(
                                            meal.subscription_meal_id,
                                          )}
                                        >
                                          {cancellingMeals.includes(
                                            meal.subscription_meal_id,
                                          )
                                            ? "Cancelling..."
                                            : "Cancel"}
                                        </button>
                                      ) : (
                                        <span className="meal-slot__state">
                                          {meal.status === "scheduled" && deliveryStatus !== "scheduled"
                                            ? "Locked"
                                            : meal.status}
                                        </span>
                                      )
                                    ) : (
                                      <span className="meal-slot__state meal-slot__state--muted">
                                        Not available
                                      </span>
                                    )}
                                  </div>
                                </div>
                                );
                              })}
                            </div>
                          </div>
                          );
                        })}
                        <button
                          type="button"
                          className={`meal-timeline__pager meal-timeline__pager--side${!hasNextDates ? " is-disabled" : ""}`}
                          onClick={() =>
                            setMealSchedulePageBySubscription((current) => ({
                              ...current,
                              [subscription.subscription_id]: Math.min(
                                pageCount - 1,
                                currentPage + 1,
                              ),
                            }))
                          }
                          disabled={!hasNextDates}
                        >
                          <span className="meal-timeline__pager-eyebrow">
                            Next
                          </span>
                          <strong>Next 3</strong>
                          <span className="meal-timeline__pager-copy">
                            {hasNextDates
                              ? "See the next continuous set of dates."
                              : "No later dates are available yet."}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })(),
              )}
            </div>
          )}
        </div>

        <div className="subscriptions-section">
          <h2>Your Active Subscriptions</h2>
          {activeSubscriptions.length === 0 ? (
            <div className="empty-state">
              <p>You don't have any active subscriptions yet.</p>
              <p className="hint">
                Visit the Mess Providers section to find and subscribe to a meal
                plan.
              </p>
            </div>
          ) : (
            <div className="subscriptions-grid">
              {activeSubscriptions.map((sub) => {
                const draft = feedbackDrafts[sub.subscription_id] || {
                  rating: "5",
                  comment: "",
                };
                const renewEnabled = hasSubscriptionEnded(sub);

                return (
                  <div
                    key={sub.subscription_id}
                    className="subscription-card active"
                  >
                    <div className="card-header">
                      <h3>{asText(sub.customer_name)}</h3>
                      <span className="status-badge active">ACTIVE</span>
                    </div>
                    <div className="card-details">
                      <div className="detail-row">
                        <span className="label">Plan Type:</span>
                        <span className="value">
                          {asText(sub.plan_type, "").toUpperCase()}
                        </span>
                      </div>
                      <div className="detail-row">
                        <span className="label">Start Date:</span>
                        <span className="value">
                          {formatDate(sub.start_date)}
                        </span>
                      </div>
                      <div className="detail-row">
                        <span className="label">End Date:</span>
                        <span className="value">
                          {formatDate(sub.end_date)}
                        </span>
                      </div>
                      <div className="detail-row">
                        <span className="label">Cancelled Meals:</span>
                        <span className="value">
                          {sub.cancelled_meals_count || 0}
                        </span>
                      </div>
                      <div className="detail-row">
                        <span className="label">Wallet Credit Earned:</span>
                        <span className="value">
                          ₹{Number(sub.wallet_credit_generated || 0).toFixed(2)}
                        </span>
                      </div>
                    </div>

                    <div className="feedback-editor">
                      <h4>Rate this provider</h4>
                      <div className="feedback-editor__row">
                        <StarRating
                          value={draft.rating}
                          editable
                          size="lg"
                          showValue
                          onChange={(value) =>
                            setFeedbackDrafts((current) => ({
                              ...current,
                              [sub.subscription_id]: {
                                ...draft,
                                rating: String(value),
                              },
                            }))
                          }
                        />
                      </div>
                      <textarea
                        value={draft.comment}
                        placeholder="Share how your current tiffin service is going..."
                        onChange={(event) =>
                          setFeedbackDrafts((current) => ({
                            ...current,
                            [sub.subscription_id]: {
                              ...draft,
                              comment: event.target.value,
                            },
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="action-btn reactivate feedback-save-btn"
                        onClick={() => handleFeedbackSubmit(sub)}
                        disabled={submittingFeedbackFor === sub.subscription_id}
                      >
                        {submittingFeedbackFor === sub.subscription_id
                          ? "Saving..."
                          : "Save Feedback"}
                      </button>
                      <div className="card-actions">
                        <button
                          type="button"
                          className="action-btn secondary"
                          onClick={() => openPauseModal(sub)}
                          disabled={pausingSubscription}
                        >
                          Pause Plan
                        </button>
                        <button
                          type="button"
                          className="action-btn cancel"
                          onClick={() => handleSubscriptionDelete(sub)}
                          disabled={
                            deletingSubscriptionId === sub.subscription_id
                          }
                        >
                          {deletingSubscriptionId === sub.subscription_id
                            ? "Cancelling..."
                            : "Cancel Subscription"}
                        </button>
                        <button
                          type="button"
                          className="action-btn reactivate"
                          onClick={() => handleRenewSubscription(sub)}
                          disabled={
                            !renewEnabled ||
                            renewingSubscriptionId === sub.subscription_id
                          }
                          title={
                            renewEnabled
                              ? "Renew this subscription"
                              : "Renew becomes available after the end date"
                          }
                        >
                          {renewingSubscriptionId === sub.subscription_id
                            ? "Renewing..."
                            : "Renew"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="subscriptions-section">
          <h2>Wallet Activity</h2>
          {wallet.transactions?.length ? (
            <div className="wallet-transactions wallet-transactions--scrollable">
              {wallet.transactions.map((transaction) => (
                <div
                  key={transaction.wallet_transaction_id}
                  className="wallet-transaction"
                >
                  <div>
                    <strong>
                      {asText(
                        transaction.note ||
                          transaction.source_type ||
                          transaction.transaction_type,
                      )}
                    </strong>
                    <p>{formatDate(transaction.created_at)}</p>
                  </div>
                  <span
                    className={
                      asText(transaction.transaction_type) === "credit"
                        ? "wallet-amount wallet-amount--credit"
                        : "wallet-amount wallet-amount--debit"
                    }
                  >
                    {asText(transaction.transaction_type) === "credit"
                      ? "+"
                      : "-"}
                    ₹{Number(transaction.amount).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <p>No wallet activity yet.</p>
              <p className="hint">
                Meal cancellation credits will appear here.
              </p>
            </div>
          )}
        </div>

        {inactiveSubscriptions.length > 0 && (
          <div className="subscriptions-section">
            <h2>Paused & Past Subscriptions</h2>
            <div className="subscriptions-grid">
              {inactiveSubscriptions.map((sub) => {
                const renewEnabled =
                  String(sub.status || "").toLowerCase() === "cancelled" ||
                  hasSubscriptionEnded(sub);

                return (
                  <div
                    key={sub.subscription_id}
                    className="subscription-card inactive"
                  >
                    <div className="card-header">
                      <h3>{asText(sub.customer_name)}</h3>
                      <span
                        className={`status-badge ${asText(sub.status, "").toLowerCase()}`}
                      >
                        {asText(sub.status, "").toUpperCase()}
                      </span>
                    </div>
                    <div className="card-details">
                      <div className="detail-row">
                        <span className="label">Plan Type:</span>
                        <span className="value">
                          {asText(sub.plan_type, "").toUpperCase()}
                        </span>
                      </div>
                      <div className="detail-row">
                        <span className="label">Start Date:</span>
                        <span className="value">
                          {formatDate(sub.start_date)}
                        </span>
                      </div>
                      <div className="detail-row">
                        <span className="label">End Date:</span>
                        <span className="value">
                          {formatDate(sub.end_date)}
                        </span>
                      </div>
                    </div>
                    <div className="card-actions">
                      {String(sub.status || "").toLowerCase() === "paused" ? (
                        <button
                          type="button"
                          className="action-btn reactivate"
                          onClick={() => handleResumeSubscription(sub)}
                          disabled={resumingSubscriptionId === sub.subscription_id}
                        >
                          {resumingSubscriptionId === sub.subscription_id
                            ? "Resuming..."
                            : "Resume Plan"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="action-btn reactivate"
                          onClick={() => handleRenewSubscription(sub)}
                          disabled={
                            !renewEnabled ||
                            renewingSubscriptionId === sub.subscription_id
                          }
                          title={
                            renewEnabled
                              ? "Renew this subscription"
                              : "Renew becomes available after the end date"
                          }
                        >
                          {renewingSubscriptionId === sub.subscription_id
                            ? "Renewing..."
                            : "Renew"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {selectedMealsSummary.count > 0 && (
          <div className="bulk-skip-bar" role="region" aria-label="Bulk meal skip">
            <div>
              <strong>{selectedMealsSummary.count} meal(s) selected</strong>
              <span> · +₹{selectedMealsSummary.totalCredit.toFixed(2)} wallet credit</span>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="btn ghost"
                onClick={() => setSelectedMealIds([])}
                disabled={bulkSkipping}
              >
                Clear
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={handleBulkSkip}
                disabled={bulkSkipping}
              >
                {bulkSkipping ? "Skipping..." : "Skip Selected Meals"}
              </button>
            </div>
          </div>
        )}

        {pauseTargetSub && (
          <div className="pause-modal-backdrop" onClick={() => setPauseTargetSub(null)}>
            <div
              className="pause-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Pause Subscription"
              onClick={(event) => event.stopPropagation()}
            >
              <h3>Pause {asText(pauseTargetSub.customer_name)}</h3>
              <p style={{ fontSize: "0.9rem", color: "#555", marginBottom: "12px" }}>
                Eligible pre-cutoff scheduled meals in your pause window are frozen and automatically rescheduled when you resume (respecting the 10 PM cutoff).
              </p>
              <form onSubmit={handlePauseSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div>
                  <label htmlFor="pause-start" style={{ display: "block", fontWeight: 600, marginBottom: "4px" }}>
                    Pause Start Date *
                  </label>
                  <input
                    id="pause-start"
                    type="date"
                    value={pauseForm.pauseStart}
                    min={formatInputDate(today)}
                    max={pauseTargetSub.end_date}
                    onChange={(event) =>
                      setPauseForm((prev) => ({ ...prev, pauseStart: event.target.value }))
                    }
                    required
                  />
                </div>
                <div>
                  <label htmlFor="pause-end" style={{ display: "block", fontWeight: 600, marginBottom: "4px" }}>
                    Pause End Date (optional)
                  </label>
                  <input
                    id="pause-end"
                    type="date"
                    value={pauseForm.pauseEnd}
                    min={pauseForm.pauseStart || formatInputDate(today)}
                    max={pauseTargetSub.end_date}
                    onChange={(event) =>
                      setPauseForm((prev) => ({ ...prev, pauseEnd: event.target.value }))
                    }
                  />
                </div>
                <div>
                  <label htmlFor="pause-reason" style={{ display: "block", fontWeight: 600, marginBottom: "4px" }}>
                    Reason (optional)
                  </label>
                  <input
                    id="pause-reason"
                    type="text"
                    placeholder="e.g., Travelling out of town"
                    value={pauseForm.reason}
                    onChange={(event) =>
                      setPauseForm((prev) => ({ ...prev, reason: event.target.value }))
                    }
                  />
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "8px" }}>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => setPauseTargetSub(null)}
                    disabled={pausingSubscription}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn primary"
                    disabled={pausingSubscription}
                  >
                    {pausingSubscription ? "Pausing..." : "Confirm Pause"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CustomerDashboard;
