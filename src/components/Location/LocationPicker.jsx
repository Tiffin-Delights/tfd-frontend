import { useEffect, useId, useRef, useState } from "react";
import { reverseGeocodeLocation, searchLocations } from "../../utils/locationIq";
import "./LocationPicker.css";

function LocationPicker({
  label = "Location",
  placeholder = "Search for your address",
  value,
  onSelect,
  onClear,
  onError,
  disabled = false,
  allowCurrentLocation = false,
  currentLocationLabel = "Use My Location",
  helperText = "",
}) {
  const inputId = useId();
  const listboxId = useId();
  const debounceRef = useRef(null);
  const requestSeqRef = useRef(0);
  const externalLabel = value?.label || "";
  const [prevExternalLabel, setPrevExternalLabel] = useState(externalLabel);
  const [query, setQuery] = useState(externalLabel);
  const [status, setStatus] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  if (externalLabel !== prevExternalLabel) {
    setPrevExternalLabel(externalLabel);
    setQuery(externalLabel);
  }

  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }
      requestSeqRef.current += 1;
    };
  }, []);

  const handlePredictionPick = (prediction) => {
    requestSeqRef.current += 1;
    setPrevExternalLabel(prediction.label);
    setQuery(prediction.label);
    setSuggestions([]);
    setIsLoading(false);
    setStatus("Location selected.");
    onSelect?.(prediction);
  };

  const handleQueryChange = (event) => {
    const nextValue = event.target.value;
    setQuery(nextValue);
    setStatus("");
    setSuggestions([]);
    onClear?.();

    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }

    const requestSeq = ++requestSeqRef.current;

    if (!nextValue.trim()) {
      setIsLoading(false);
      return;
    }

    debounceRef.current = window.setTimeout(() => {
      setIsLoading(true);
      searchLocations(nextValue)
        .then((predictions) => {
          if (requestSeq !== requestSeqRef.current) {
            return;
          }
          setIsLoading(false);
          setSuggestions(predictions);
        })
        .catch((error) => {
          if (requestSeq !== requestSeqRef.current) {
            return;
          }
          setIsLoading(false);
          setSuggestions([]);
          onError?.(error.message || "Unable to fetch location suggestions.");
        });
    }, 250);
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      onError?.("Browser geolocation is not supported on this device.");
      return;
    }

    const requestSeq = ++requestSeqRef.current;
    setIsLoading(true);
    setStatus("Fetching your location...");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const latitude = Number(coords.latitude);
        const longitude = Number(coords.longitude);

        reverseGeocodeLocation(latitude, longitude)
          .then((nextLocation) => {
            if (requestSeq !== requestSeqRef.current) {
              return;
            }
            setIsLoading(false);
            setPrevExternalLabel(nextLocation.label);
            setQuery(nextLocation.label);
            setSuggestions([]);
            setStatus("Current location selected.");
            onSelect?.(nextLocation);
          })
          .catch((error) => {
            if (requestSeq !== requestSeqRef.current) {
              return;
            }
            setIsLoading(false);
            setStatus("");
            onError?.(error.message || "We found your coordinates but could not read the address.");
          });
      },
      (error) => {
        if (requestSeq !== requestSeqRef.current) {
          return;
        }
        setIsLoading(false);
        setStatus("");
        if (error.code === error.PERMISSION_DENIED) {
          onError?.("Location permission was denied. Please search manually.");
          return;
        }
        onError?.("Unable to fetch your current location right now.");
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  };

  return (
    <div className="location-picker">
      <label htmlFor={inputId}>{label}</label>
      {allowCurrentLocation && (
        <button
          type="button"
          className="location-picker__action"
          onClick={handleUseCurrentLocation}
          disabled={disabled || isLoading}
        >
          {currentLocationLabel}
        </button>
      )}
      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={suggestions.length > 0}
        aria-controls={suggestions.length > 0 ? listboxId : undefined}
        value={query}
        onChange={handleQueryChange}
        placeholder={placeholder}
        autoComplete="off"
        disabled={disabled}
      />
      {helperText && <p className="location-picker__hint">{helperText}</p>}
      {isLoading && !status && <p className="location-picker__status">Searching places...</p>}
      {status && <p className="location-picker__status">{status}</p>}
      {suggestions.length > 0 && (
        <div id={listboxId} className="location-picker__results" role="listbox" aria-label={`${label} suggestions`}>
          {suggestions.map((prediction) => (
            <button
              key={`${prediction.placeId}-${prediction.latitude}-${prediction.longitude}`}
              type="button"
              role="option"
              aria-selected={false}
              className="location-picker__result"
              onClick={() => handlePredictionPick(prediction)}
            >
              {prediction.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default LocationPicker;
