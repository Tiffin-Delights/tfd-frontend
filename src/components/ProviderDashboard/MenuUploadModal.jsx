import { useEffect, useRef, useState } from "react";
import { uploadMenuDish, getMyMenu, deleteMenuDish } from "../../api/client";
import "./MenuUploadModal.css";

function MenuUploadModal({ auth, isOpen, onClose, onUploadSuccess }) {
  const [formData, setFormData] = useState({
    day: "monday",
    meal_type: "breakfast",
    dishes: ""
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [menuItems, setMenuItems] = useState([]);
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [activeTab, setActiveTab] = useState("form");
  const token = auth?.token;
  const closeTimeoutRef = useRef(null);

  const days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
  const mealTypes = ["breakfast", "lunch", "snacks", "dinner"];

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) {
        window.clearTimeout(closeTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen || !token) {
      return undefined;
    }

    let cancelled = false;

    async function loadMenuOnOpen() {
      try {
        setLoadingMenu(true);
        const data = await getMyMenu(token);
        if (!cancelled) {
          setMenuItems(data || []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Failed to load menu");
        }
      } finally {
        if (!cancelled) {
          setLoadingMenu(false);
        }
      }
    }

    loadMenuOnOpen();

    return () => {
      cancelled = true;
    };
  }, [isOpen, token]);

  const loadExistingMenu = async () => {
    try {
      setLoadingMenu(true);
      const data = await getMyMenu(token);
      setMenuItems(data || []);
    } catch (err) {
      setError(err.message || "Failed to load menu");
    } finally {
      setLoadingMenu(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (!formData.dishes.trim()) {
      setError("Please enter at least one dish");
      return;
    }

    try {
      setLoading(true);
      const dishesArray = formData.dishes
        .split(",")
        .map((dish) => dish.trim())
        .filter((dish) => dish.length > 0);

      const payload = {
        day: formData.day,
        meal_type: formData.meal_type,
        dishes: dishesArray
      };

      await uploadMenuDish(token, payload);

      setSuccess(true);
      setFormData((prev) => ({
        ...prev,
        dishes: ""
      }));

      await loadExistingMenu();

      if (closeTimeoutRef.current) {
        window.clearTimeout(closeTimeoutRef.current);
      }
      closeTimeoutRef.current = window.setTimeout(() => {
        setSuccess(false);
        onUploadSuccess?.();
      }, 1500);
    } catch (err) {
      setError(err.message || "Failed to upload menu item");
    } finally {
      setLoading(false);
    }
  };

  const resolveMenuItemId = (item) => {
    const rawId = item?.menu_id ?? item?.id;
    const id = Number(rawId);
    return Number.isFinite(id) ? id : null;
  };

  const handleDeleteItem = async (itemId) => {
    if (!Number.isFinite(Number(itemId))) {
      setError("Unable to delete this item because its ID is invalid. Please refresh and try again.");
      return;
    }

    try {
      setDeleteLoading(itemId);
      setError(null);
      await deleteMenuDish(token, itemId);
      setConfirmDeleteId(null);
      await loadExistingMenu();
    } catch (err) {
      setError("Failed to delete menu item: " + (err.message || "Unknown error"));
    } finally {
      setDeleteLoading(null);
    }
  };

  const groupMenuByDayAndMeal = () => {
    const grouped = {};
    menuItems.forEach((item) => {
      const key = `${item.day}-${item.meal_type}`;
      if (!grouped[key]) {
        grouped[key] = [];
      }
      grouped[key].push(item);
    });
    return grouped;
  };

  if (!isOpen) return null;

  const groupedMenu = groupMenuByDayAndMeal();

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content menu-upload-modal large-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Manage Menu Items"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>Manage Menu Items</h2>
          <button type="button" className="close-btn" aria-label="Close" onClick={onClose}>✕</button>
        </div>

        <div className="menu-tabs">
          <button
            type="button"
            className={`tab-btn ${activeTab === "form" ? "active" : ""}`}
            onClick={() => setActiveTab("form")}
          >
            Add New Item
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "view" ? "active" : ""}`}
            onClick={() => setActiveTab("view")}
          >
            View All Items ({menuItems.length})
          </button>
        </div>

        {error && <div className="error-message">{error}</div>}

        {activeTab === "form" && (
          <>
            {success && (
              <div className="success-message">
                Menu item added successfully!
              </div>
            )}

            <form onSubmit={handleSubmit} className="menu-form">
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="day">Day of Week *</label>
                  <select
                    id="day"
                    name="day"
                    value={formData.day}
                    onChange={handleChange}
                    required
                  >
                    {days.map((day) => (
                      <option key={day} value={day}>
                        {day.charAt(0).toUpperCase() + day.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="meal_type">Meal Type *</label>
                  <select
                    id="meal_type"
                    name="meal_type"
                    value={formData.meal_type}
                    onChange={handleChange}
                    required
                  >
                    {mealTypes.map((type) => (
                      <option key={type} value={type}>
                        {type.charAt(0).toUpperCase() + type.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="dishes">Dishes (comma-separated) *</label>
                <textarea
                  id="dishes"
                  name="dishes"
                  value={formData.dishes}
                  onChange={handleChange}
                  placeholder="e.g., Aloo Paratha, Curd, Pickle"
                  rows="3"
                  required
                />
                <small>Separate multiple dishes with commas</small>
              </div>

              <button
                type="submit"
                className="submit-btn"
                disabled={loading}
              >
                {loading ? "Adding..." : "Add Menu Item"}
              </button>
            </form>
          </>
        )}

        {activeTab === "view" && (
          <>
            {loadingMenu ? (
              <div className="loading-message">Loading menu items...</div>
            ) : menuItems.length === 0 ? (
              <div className="empty-state">
                <p>No menu items added yet. Start by creating your first menu item!</p>
              </div>
            ) : (
              <div className="menu-items-container">
                {Object.entries(groupedMenu).map(([key, items]) => {
                  const [day, mealType] = key.split("-");
                  return (
                    <div key={key} className="menu-section">
                      <h4 className="menu-section-title">
                        {day.charAt(0).toUpperCase() + day.slice(1)} - {mealType.charAt(0).toUpperCase() + mealType.slice(1)}
                      </h4>
                      <div className="menu-items-list">
                        {items.map((item, index) => {
                          const itemId = resolveMenuItemId(item);
                          const reactKey = itemId ?? `${key}-${index}`;
                          const isConfirming = confirmDeleteId === itemId;

                          return (
                            <div key={reactKey} className="menu-item-card">
                              <div className="menu-item-content">
                                <div className="menu-item-dishes">
                                  {Array.isArray(item.dishes)
                                    ? item.dishes.join(", ")
                                    : item.dishes}
                                </div>
                              </div>
                              {isConfirming ? (
                                <div style={{ display: "flex", gap: "6px" }}>
                                  <button
                                    type="button"
                                    className="delete-item-btn"
                                    onClick={() => handleDeleteItem(itemId)}
                                    disabled={deleteLoading === itemId}
                                  >
                                    {deleteLoading === itemId ? "..." : "Confirm"}
                                  </button>
                                  <button
                                    type="button"
                                    className="delete-item-btn"
                                    onClick={() => setConfirmDeleteId(null)}
                                    disabled={deleteLoading === itemId}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="delete-item-btn"
                                  onClick={() => setConfirmDeleteId(itemId)}
                                  disabled={itemId === null || deleteLoading === itemId}
                                  aria-label="Delete menu item"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default MenuUploadModal;
