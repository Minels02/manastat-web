import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import Layout from "./components/Layout";
import CollectionPage from "./pages/CollectionPage";
import GroupsPage from "./pages/GroupsPage";
import ProfilePage from "./pages/ProfilePage";
import MyDecksPage from "./pages/MyDecksPage";
import DeckDetailPage from "./pages/DeckDetailPage";
import ExplorePage from "./pages/ExplorePage";
import SharedDeckPage from "./pages/SharedDeckPage";

const PAGE_TITLES = {
  decks: "My Decks",
  groups: "Groups & Matches",
  collection: "Personal Collection",
  search: "Explore Players & Decks",
  profile: "My Profile",
};

function getSharedDeckIdFromUrl() {
  const match = window.location.pathname.match(/^\/deck\/([0-9a-fA-F-]{36})\/?$/);
  if (match) return match[1];
  const params = new URLSearchParams(window.location.search);
  return params.get("deck") || null;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [activeTab, setActiveTab] = useState("decks");
  const [selectedDeck, setSelectedDeck] = useState(null);
  const [viewingProfileId, setViewingProfileId] = useState(null);
  const [sharedDeckId, setSharedDeckId] = useState(() => getSharedDeckIdFromUrl());
  const [showAuth, setShowAuth] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setChecking(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      if (nextSession) setShowAuth(false);
    });

    const onPopState = () => setSharedDeckId(getSharedDeckIdFromUrl());
    window.addEventListener("popstate", onPopState);

    return () => {
      sub.subscription.unsubscribe();
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  if (sharedDeckId) {
    return (
      <SharedDeckPage
        deckId={sharedDeckId}
        session={session}
        onGoHome={() => {
          window.history.pushState({}, "", "/");
          setSharedDeckId(null);
          setShowAuth(false);
        }}
        onExitShared={() => {
          window.history.pushState({}, "", "/");
          setSharedDeckId(null);
          if (!session) setShowAuth(true);
        }}
      />
    );
  }

  if (checking) {
    return (
      <div className="login-wrap">
        <p style={{ color: "var(--muted)" }}>Loading LotusStat...</p>
      </div>
    );
  }

  if (!session) {
    if (!showAuth) {
      return <LandingPage onOpenAuth={() => setShowAuth(true)} />;
    }
    return (
      <div style={{ position: "relative" }}>
        <button
          type="button"
          className="ms-btn-ghost"
          onClick={() => setShowAuth(false)}
          style={{ position: "fixed", top: 18, left: 18, zIndex: 20 }}
        >
          ← Home
        </button>
        <LoginPage />
      </div>
    );
  }

  return (
    <Layout
      activeTab={activeTab}
      onChangeTab={(tab) => {
        setActiveTab(tab);
        setSelectedDeck(null);
        setViewingProfileId(null);
      }}
      userEmail={session.user?.email || ""}
      onLogout={() => {
        setShowAuth(false);
        supabase.auth.signOut();
      }}
    >
      {activeTab === "decks" ? (
        selectedDeck ? (
          <DeckDetailPage
            user={session.user}
            deck={selectedDeck}
            onBack={() => setSelectedDeck(null)}
            onDeckUpdated={(updated) => setSelectedDeck(updated)}
            onDeckDeleted={() => setSelectedDeck(null)}
          />
        ) : (
          <MyDecksPage
            user={session.user}
            onOpenDeck={(deck) => setSelectedDeck(deck)}
          />
        )
      ) : activeTab === "profile" ? (
        <ProfilePage
          userId={session.user.id}
          userEmail={session.user?.email || ""}
          initialTargetUserId={viewingProfileId}
          onLogout={() => {
            setShowAuth(false);
            supabase.auth.signOut();
          }}
        />
      ) : activeTab === "collection" ? (
        <CollectionPage userId={session.user.id} />
      ) : activeTab === "groups" ? (
          <GroupsPage
            userId={session.user.id}
            onOpenProfile={(targetUid) => {
              setViewingProfileId(targetUid === session.user.id ? null : targetUid);
              setActiveTab("profile");
            }}
          />
      ) : activeTab === "search" ? (
        <ExplorePage currentUserId={session.user.id} />
      ) : (
        <div className="card-panel">
          <h2 style={{ marginBottom: 8 }}>{PAGE_TITLES[activeTab]}</h2>
          <p style={{ color: "var(--muted)" }}>
            Signed in as <strong>{session.user?.email}</strong>. This section is ready to be populated.
          </p>
        </div>
      )}
    </Layout>
  );
}