import { useCallback, useEffect, useMemo, useState } from "react";
import {
  bulkUpdateDispatchStatus,
  getProviderDispatch,
  updateDispatchStatus,
} from "../../api/client";
import "./ModalsCommon.css";

function getLocalToday() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const NEXT_STATUS = {
  scheduled: "preparing",
  preparing: "out_for_delivery",
  out_for_delivery: "delivered",
};

const STATUS_LABELS = {
  scheduled: "Scheduled",
  preparing: "Preparing",
  out_for_delivery: "Out for Delivery",
  delivered: "Delivered",
};

function DispatchModal({ auth, isOpen, onClose, onDispatchUpdated }) {
  const [serviceDate, setServiceDate] = useState(getLocalToday);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [bulkUpdatingSlot, setBulkUpdatingSlot] = useState("");
  const [error, setError] = useState("");
  const token = auth?.token;

  const loadDispatch = useCallback(async () => {
    if (!token || !isOpen) {
      return;
    }
    try {
      setLoading(true);
      setError("");
      const data = await getProviderDispatch(token, serviceDate);
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err?.message || "Failed to load kitchen dispatch.");
    } finally {
      setLoading(false);
    }
  }, [isOpen, serviceDate, token]);

  useEffect(() => {
    if (isOpen && token) {
      loadDispatch();
    }
  }, [isOpen, token, loadDispatch]);

  const groupedByMeal = useMemo(() => {
    const groups = { breakfast: [], lunch: [], dinner: [] };
    items.forEach((item) => {
      if (groups[item.meal_type]) {
        groups[item.meal_type].push(item);
      }
    });
    return groups;
  }, [items]);

  const handleAdvanceSingle = async (item) => {
    const nextStatus = NEXT_STATUS[item.delivery_status];
    if (!nextStatus) {
      return;
    }
    try {
      setUpdatingId(item.subscription_meal_id);
      setError("");
      await updateDispatchStatus(token, item.subscription_meal_id, nextStatus);
      await loadDispatch();
      onDispatchUpdated?.();
    } catch (err) {
      setError(err?.message || "Failed to update meal dispatch status.");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleBulkAdvance = async (mealType, nextStatus) => {
    try {
      setBulkUpdatingSlot(`${mealType}-${nextStatus}`);
      setError("");
      await bulkUpdateDispatchStatus(token, {
        service_date: serviceDate,
        meal_type: mealType,
        delivery_status: nextStatus,
      });
      await loadDispatch();
      onDispatchUpdated?.();
    } catch (err) {
      setError(err?.message || "Failed to bulk update dispatch status.");
    } finally {
      setBulkUpdatingSlot("");
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content feedback-modal large-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Kitchen Dispatch"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>Kitchen Dispatch</h2>
          <button type="button" className="close-btn" aria-label="Close" onClick={onClose}>✕</button>
        </div>

        <div className="form-group" style={{ marginBottom: "16px" }}>
          <label htmlFor="dispatch-date">Service Date</label>
          <input
            id="dispatch-date"
            type="date"
            value={serviceDate}
            onChange={(event) => setServiceDate(event.target.value)}
          />
        </div>

        {error && <div className="error-message">{error}</div>}

        {loading ? (
          <div className="loading-message">Loading dispatch schedule...</div>
        ) : items.length === 0 ? (
          <div className="empty-state">No meals scheduled for {serviceDate}.</div>
        ) : (
          <div className="feedback-list">
            {["breakfast", "lunch", "dinner"].map((mealType) => {
              const slotItems = groupedByMeal[mealType] || [];
              if (slotItems.length === 0) {
                return null;
              }
              const activeItems = slotItems.filter((item) => item.status !== "cancelled");

              return (
                <div key={mealType} className="feedback-card">
                  <div className="detail-row" style={{ marginBottom: "10px" }}>
                    <strong>{mealType.toUpperCase()} ({activeItems.length} active)</strong>
                    {activeItems.length > 0 && (
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                        {["preparing", "out_for_delivery", "delivered"].map((targetStatus) => (
                          <button
                            key={targetStatus}
                            type="button"
                            className="action-btn secondary"
                            disabled={Boolean(bulkUpdatingSlot)}
                            onClick={() => handleBulkAdvance(mealType, targetStatus)}
                          >
                            {bulkUpdatingSlot === `${mealType}-${targetStatus}`
                              ? "Updating..."
                              : `Mark All ${STATUS_LABELS[targetStatus]}`}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {slotItems.map((item) => {
                    const nextStatus = item.status === "cancelled" ? null : NEXT_STATUS[item.delivery_status];
                    return (
                      <div
                        key={item.subscription_meal_id}
                        style={{
                          padding: "10px 0",
                          borderTop: "1px solid rgba(0,0,0,0.08)",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "12px",
                        }}
                      >
                        <div>
                          <strong>{item.customer_name}</strong>{" "}
                          {item.customer_phone ? <span>({item.customer_phone})</span> : null}
                          <div style={{ fontSize: "0.85rem", color: "#555" }}>
                            {item.delivery_address || "Address not provided"}
                          </div>
                          {item.dishes?.length > 0 && (
                            <div style={{ fontSize: "0.82rem", color: "#666" }}>
                              Dishes: {item.dishes.join(", ")}
                            </div>
                          )}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span className="status-badge">
                            {item.status === "cancelled"
                              ? "CANCELLED"
                              : STATUS_LABELS[item.delivery_status] || item.delivery_status}
                          </span>
                          {nextStatus && (
                            <button
                              type="button"
                              className="action-btn primary"
                              disabled={updatingId === item.subscription_meal_id}
                              onClick={() => handleAdvanceSingle(item)}
                            >
                              {updatingId === item.subscription_meal_id
                                ? "..."
                                : `Mark ${STATUS_LABELS[nextStatus]}`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default DispatchModal;
