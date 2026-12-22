import "./LoginModal.css";

function RoleSelectModal({ onSelect, onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Select Account Role"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
          ✕
        </button>

        <div className="modal-accent" />
        <h2 className="modal-title">Welcome Back!</h2>
        <p className="modal-subtitle">Who are you logging in as?</p>

        <div className="role-options">
          <button
            type="button"
            className="role-card"
            onClick={() => onSelect("customer")}
          >
            <span className="role-card__icon">🍱</span>
            <span className="role-card__label">Want to eat!</span>
            <span className="role-card__sub">
              Order & manage your tiffin
            </span>
          </button>

          <button
            type="button"
            className="role-card"
            onClick={() => onSelect("provider")}
          >
            <span className="role-card__icon">🏪</span>
            <span className="role-card__label">List your business</span>
            <span className="role-card__sub">
              Tiffin service business
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default RoleSelectModal;
