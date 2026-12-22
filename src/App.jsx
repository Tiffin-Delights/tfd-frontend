import { useCallback, useEffect, useState } from "react";
import "./App.css";
import { setUnauthorizedHandler } from "./api/client";
import MyNavbar from "./components/Navbar/Navbar";
import Hero from "./components/Hero";
import About from "./components/About";
import HowItWorks from "./components/HowItWorks";
import Menu from "./components/Menu";
import Testimonials from "./components/Testimonials";
import FAQ from "./components/FAQ";
import MessProviders from "./components/MessProviders";
import ProviderDashboard from "./components/ProviderDashboard/ProviderDashboard";
import CustomerDashboard from "./components/CustomerDashboard/CustomerDashboard";
import PublicProviderDetails from "./components/PublicProviderDetails";

function readPublicProviderRoute() {
  const match = window.location.pathname.match(/^\/providers\/(\d+)\/?$/);
  return match ? Number(match[1]) : null;
}

function App() {
  const [publicProviderId, setPublicProviderId] = useState(readPublicProviderRoute);
  const [dietTheme, setDietTheme] = useState(() => {
    try {
      return localStorage.getItem("tfd_diet_theme") || "nonveg";
    } catch {
      return "nonveg";
    }
  });
  const [auth, setAuth] = useState(() => {
    try {
      const raw = localStorage.getItem("tfd_auth");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [showCustomerDashboard, setShowCustomerDashboard] = useState(false);
  const [customerDashboardRefreshKey, setCustomerDashboardRefreshKey] = useState(0);

  useEffect(() => {
    const handlePopState = () => setPublicProviderId(readPublicProviderRoute());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const openPublicProviderPage = (providerId) => {
    window.history.pushState({}, "", `/providers/${providerId}`);
    setPublicProviderId(providerId);
    window.scrollTo(0, 0);
  };

  const goToHomePage = () => {
    window.history.pushState({}, "", "/");
    setPublicProviderId(null);
    window.scrollTo(0, 0);
  };

  const handleLogout = useCallback(() => {
    try {
      localStorage.removeItem("tfd_auth");
    } catch {
      // ignore storage errors
    }
    setAuth(null);
    setShowCustomerDashboard(false);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleLogout);
    return () => setUnauthorizedHandler(null);
  }, [handleLogout]);

  const handleLoginSuccess = (loginResult) => {
    if (!loginResult?.access_token || !loginResult?.user) {
      return;
    }

    const nextAuth = {
      token: loginResult.access_token,
      user: loginResult.user,
    };

    setAuth(nextAuth);
    try {
      localStorage.setItem("tfd_auth", JSON.stringify(nextAuth));
    } catch {
      // ignore storage errors
    }
    setShowCustomerDashboard(false);
  };

  const handleAuthUserUpdate = (nextUser) => {
    setAuth((current) => {
      if (!current?.token) {
        return current;
      }

      const nextAuth = {
        ...current,
        user: nextUser,
      };
      try {
        localStorage.setItem("tfd_auth", JSON.stringify(nextAuth));
      } catch {
        // ignore storage errors
      }
      return nextAuth;
    });
  };

  useEffect(() => {
    document.documentElement.dataset.theme = dietTheme;
    try {
      localStorage.setItem("tfd_diet_theme", dietTheme);
    } catch {
      // ignore storage write issues
    }
  }, [dietTheme]);

  return (
    <>
      <MyNavbar
        onLoginSuccess={handleLoginSuccess}
        onLogout={handleLogout}
        auth={auth}
        dietTheme={dietTheme}
        onThemeToggle={() => setDietTheme((current) => (current === "veg" ? "nonveg" : "veg"))}
      />
      <main className="page">
        {publicProviderId ? (
          <PublicProviderDetails providerId={publicProviderId} onBack={goToHomePage} />
        ) : auth?.user?.role === "provider" ? (
          <ProviderDashboard auth={auth} onAuthUserUpdate={handleAuthUserUpdate} />
        ) : auth?.token ? (
          <>
            <div className="providers-page-header">
              {showCustomerDashboard ? (
                <button className="btn ghost" onClick={() => setShowCustomerDashboard(false)}>
                  Browse Providers
                </button>
              ) : (
                <button className="btn ghost" onClick={() => setShowCustomerDashboard(true)}>
                  My Subscriptions
                </button>
              )}
            </div>
            {showCustomerDashboard ? (
              <CustomerDashboard auth={auth} refreshKey={customerDashboardRefreshKey} />
            ) : (
              <MessProviders
                auth={auth}
                dietTheme={dietTheme}
                onAuthUserUpdate={handleAuthUserUpdate}
                onSubscriptionCreated={() => {
                  setCustomerDashboardRefreshKey((prev) => prev + 1);
                  setShowCustomerDashboard(true);
                }}
              />
            )}
          </>
        ) : (
          <>
            <Hero dietTheme={dietTheme} />
            <About />
            <HowItWorks dietTheme={dietTheme} />
            <Menu />
            <Testimonials dietTheme={dietTheme} onOpenProvider={openPublicProviderPage} />
            <FAQ />
          </>
        )}
      </main>
    </>
  );
}

export default App;
