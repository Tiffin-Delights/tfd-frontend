import { useEffect, useRef, useState } from "react";
import { deleteProviderPhoto, getProviderPhotos, uploadProviderPhotos } from "../../api/client";
import "./ModalsCommon.css";

function ProviderPhotosModal({ auth, isOpen, onClose, onUploadSuccess }) {
  const [photos, setPhotos] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [error, setError] = useState(null);
  const fileInputRef = useRef(null);
  const token = auth?.token;

  useEffect(() => {
    if (!isOpen || !token) {
      return undefined;
    }

    let cancelled = false;

    async function loadPhotosOnOpen() {
      try {
        setLoading(true);
        setError(null);
        const data = await getProviderPhotos(token);
        if (!cancelled) {
          setPhotos(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Failed to load photos");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadPhotosOnOpen();

    return () => {
      cancelled = true;
    };
  }, [isOpen, token]);

  const refreshPhotos = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getProviderPhotos(token);
      setPhotos(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || "Failed to load photos");
    } finally {
      setLoading(false);
    }
  };

  const remainingSlots = Math.max(0, 5 - photos.length);

  const handleUpload = async () => {
    if (!selectedFiles.length) {
      return;
    }
    if (selectedFiles.length > remainingSlots) {
      setError(`You can upload at most ${remainingSlots} more photo(s).`);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      await uploadProviderPhotos(token, selectedFiles);
      setSelectedFiles([]);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      await refreshPhotos();
      onUploadSuccess?.();
    } catch (err) {
      setError(err.message || "Failed to upload photos");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (photoId) => {
    try {
      setDeletingPhotoId(photoId);
      setError(null);
      await deleteProviderPhoto(token, photoId);
      setConfirmDeleteId(null);
      await refreshPhotos();
      onUploadSuccess?.();
    } catch (err) {
      setError(err.message || "Failed to delete photo");
    } finally {
      setDeletingPhotoId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content feedback-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Provider Photos"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-header">
          <h2>Provider Photos</h2>
          <button type="button" className="close-btn" aria-label="Close" onClick={onClose}>✕</button>
        </div>

        {error && <div className="error">{error}</div>}

        <div className="menu-form">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            disabled={remainingSlots === 0 || saving}
            onChange={(event) => {
              setError(null);
              const rawFiles = Array.from(event.target.files || []);
              if (rawFiles.length > remainingSlots) {
                setError(`Only ${remainingSlots} photo slot(s) remaining; extra files were ignored.`);
              }
              setSelectedFiles(rawFiles.slice(0, remainingSlots));
            }}
          />
          <button
            type="button"
            className="action-btn primary"
            onClick={handleUpload}
            disabled={saving || !selectedFiles.length || remainingSlots === 0}
          >
            {saving ? "Uploading..." : remainingSlots === 0 ? "Photo Limit Reached (5/5)" : "Upload Photos"}
          </button>
        </div>

        {loading ? (
          <div className="loading">Loading photos...</div>
        ) : photos.length === 0 ? (
          <div className="empty-state">No photos uploaded yet</div>
        ) : (
          <div className="feedback-list">
            {photos.map((photo) => (
              <div key={photo.photo_id} className="feedback-card">
                <img
                  src={photo.photo_url}
                  alt="Provider"
                  style={{ width: "100%", height: "180px", objectFit: "cover", borderRadius: "12px", marginBottom: "12px" }}
                />
                <div className="detail-row">
                  <span>Display Order</span>
                  <strong>{photo.display_order}</strong>
                </div>
                {confirmDeleteId === photo.photo_id ? (
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      className="action-btn secondary"
                      onClick={() => handleDelete(photo.photo_id)}
                      disabled={deletingPhotoId === photo.photo_id}
                    >
                      {deletingPhotoId === photo.photo_id ? "Deleting..." : "Confirm Delete"}
                    </button>
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() => setConfirmDeleteId(null)}
                      disabled={deletingPhotoId === photo.photo_id}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="action-btn secondary"
                    onClick={() => setConfirmDeleteId(photo.photo_id)}
                    disabled={deletingPhotoId === photo.photo_id}
                  >
                    Delete
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default ProviderPhotosModal;
