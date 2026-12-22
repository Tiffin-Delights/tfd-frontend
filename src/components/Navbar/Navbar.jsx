import "./Navbar.css";
import loginIcon from "../../assets/Nav/login-icon.png";
import logo from "../../assets/Nav/logo.png";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../../api/client";
import LoginFlow from "../Auth/LoginFlow";
import AccountModal from "./AccountModal";

function formatRelativeTime(isoString) {
  if (!isoString) {
    return "";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSeconds < 60) return "Just now";
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  return date.toLocaleDateString();
}

function MyNavbar({
  onLoginSuccess,
  onLogout,
  auth,
  dietTheme,
  onThemeToggle,
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const userMenuRef = useRef(null);
  const notificationsRef = useRef(null);

  const token = auth?.token;

  const loadNotifications = useCallback(async () => {
    if (!token) {
      return;
    }
    try {
      const data = await getNotifications(token, 20, 0);
      setNotifications(Array.isArray(data?.items) ? data.items : []);
      setUnreadCount(Number(data?.unread_count || 0));
    } catch {
      // ignore transient notification polling failures
    }
  }, [token]);

  useEffect(() => {
    if (!auth?.token) {
      return undefined;
    }
    const kickoff = window.setTimeout(() => {
      loadNotifications();
    }, 0);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadNotifications();
      }
    }, 45000);
    return () => {
      window.clearTimeout(kickoff);
      window.clearInterval(intervalId);
    };
  }, [auth?.token, loadNotifications]);

  useEffect(() => {
    const handleDocumentClick = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setShowUserMenu(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(event.target)) {
        setShowNotifications(false);
      }
    };

    document.addEventListener("mousedown", handleDocumentClick);
    return () => document.removeEventListener("mousedown", handleDocumentClick);
  }, []);

  const toggleMenu = () => {
    setIsMenuOpen((current) => !current);
  };

  const closeMenu = () => {
    setIsMenuOpen(false);
  };

  const handleLogoutClick = () => {
    setShowUserMenu(false);
    setShowNotifications(false);
    setShowAccountModal(false);
    setNotifications([]);
    setUnreadCount(0);
    closeMenu();
    onLogout?.();
  };

  const handleNotificationClick = async (item) => {
    if (item.is_read || !auth?.token) {
      return;
    }
    try {
      await markNotificationRead(auth.token, item.notification_id);
      setNotifications((prev) =>
        prev.map((n) =>
          n.notification_id === item.notification_id ? { ...n, is_read: true } : n,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    if (!auth?.token || unreadCount === 0) {
      return;
    }
    try {
      await markAllNotificationsRead(auth.token);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  return (
    <header className="header">
      <nav className="navbar">
        <div className="nav-left">
          <img src={logo} alt="Tiffin Delights" className="logo" />
        </div>

        <ul className={`nav-menu ${isMenuOpen ? "active" : ""}`}>
          {!auth?.token && (
            <>
              <li><a href="#home" onClick={closeMenu}>Home</a></li>
              <li><a href="#about" onClick={closeMenu}>About Us</a></li>
              <li><a href="#menu" onClick={closeMenu}>Highlights</a></li>
              <li><a href="#contact" onClick={closeMenu}>Contact Us</a></li>
            </>
          )}
          <li className="diet-toggle-item">
            <button
              type="button"
              className={`diet-toggle ${dietTheme === "veg" ? "is-veg" : "is-nonveg"}`}
              onClick={onThemeToggle}
              aria-label={`Switch to ${dietTheme === "veg" ? "non-veg" : "veg"} theme`}
              aria-pressed={dietTheme === "veg"}
            >
              <span className="diet-toggle__label diet-toggle__label--left">Non-Veg</span>
              <span className="diet-toggle__track" aria-hidden="true">
                <span className="diet-toggle__thumb" />
              </span>
              <span className="diet-toggle__label diet-toggle__label--right">Veg</span>
            </button>
          </li>
        </ul>

        <div className="nav-right">
          {auth?.token ? (
            <div className="auth-section">
              <span className="user-info">Welcome : {auth?.user?.name}</span>

              <div className="notif-menu" ref={notificationsRef}>
                <button
                  type="button"
                  className="notif-bell-btn"
                  aria-label="Open notifications"
                  aria-expanded={showNotifications}
                  onClick={() => {
                    const next = !showNotifications;
                    setShowNotifications(next);
                    if (next) {
                      loadNotifications();
                    }
                  }}
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5-6.71V3a2 2 0 1 0-4 0v1.29A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z"
                    />
                  </svg>
                  {unreadCount > 0 && (
                    <span className="notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>
                  )}
                </button>

                {showNotifications && (
                  <div className="notif-dropdown" role="dialog" aria-label="Notifications">
                    <div className="notif-dropdown__header">
                      <strong>Notifications</strong>
                      {unreadCount > 0 && (
                        <button type="button" className="notif-mark-all" onClick={handleMarkAllRead}>
                          Mark all read
                        </button>
                      )}
                    </div>
                    {notifications.length === 0 ? (
                      <p className="notif-empty">No notifications yet.</p>
                    ) : (
                      <ul className="notif-list">
                        {notifications.map((item) => (
                          <li key={item.notification_id}>
                            <button
                              type="button"
                              className={`notif-item ${item.is_read ? "is-read" : "is-unread"}`}
                              onClick={() => handleNotificationClick(item)}
                            >
                              <div className="notif-item__top">
                                <span className="notif-item__title">{item.title}</span>
                                <span className="notif-item__time">{formatRelativeTime(item.created_at)}</span>
                              </div>
                              <p className="notif-item__msg">{item.message}</p>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              <div className="user-menu" ref={userMenuRef}>
                <button
                  className="login-btn user-menu-trigger"
                  onClick={() => setShowUserMenu((current) => !current)}
                  type="button"
                  aria-label="Open user menu"
                  aria-expanded={showUserMenu}
                >
                  <span className="login-btn__border" aria-hidden="true" />
                  <span className="login-btn__content">
                    <img src={loginIcon} alt="" className="login-icon" aria-hidden="true" />
                  </span>
                </button>

                {showUserMenu && (
                  <div className="user-menu-dropdown" role="menu" aria-label="User menu">
                    <button
                      type="button"
                      className="user-menu-item"
                      onClick={() => {
                        setShowUserMenu(false);
                        setShowAccountModal(true);
                      }}
                    >
                      Change Password
                    </button>
                    <button
                      type="button"
                      className="user-menu-item"
                      onClick={handleLogoutClick}
                    >
                      Log Out
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <LoginFlow
              onCustomerLoginSuccess={onLoginSuccess}
              onProviderLoginSuccess={onLoginSuccess}
            >
              {(openLogin) => (
                <button
                  className="login-btn"
                  onClick={openLogin}
                  type="button"
                  aria-label="Open login options"
                  data-tooltip="Log In"
                >
                  <span className="login-btn__border" aria-hidden="true" />
                  <span className="login-btn__content">
                    <img src={loginIcon} alt="" className="login-icon" aria-hidden="true" />
                    <span className="login-btn__text">Log In</span>
                  </span>
                </button>
              )}
            </LoginFlow>
          )}

          <button
            type="button"
            className={`hamburger ${isMenuOpen ? "active" : ""}`}
            onClick={toggleMenu}
            aria-label="Toggle navigation menu"
            aria-expanded={isMenuOpen}
          >
            <span className="bar"></span>
            <span className="bar"></span>
            <span className="bar"></span>
          </button>
        </div>
      </nav>

      <AccountModal
        auth={auth}
        isOpen={showAccountModal}
        onClose={() => setShowAccountModal(false)}
      />
    </header>
  );
}

export default MyNavbar;
