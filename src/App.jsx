import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import LoginPage from "./pages/LoginPage";
import Layout from "./components/Layout";
import CollectionPage from "./pages/CollectionPage";
import GroupsPage from "./pages/GroupsPage";
import ProfilePage from "./pages/ProfilePage";
import MyDecksPage from "./pages/MyDecksPage";
import DeckDetailPage from "./pages/DeckDetailPage";
import ExplorePage from "./pages/ExplorePage";
const PAGE_TITLES = {
  decks: "I Miei Mazzi",
  groups: "Gruppi e Partite",
  collection: "Collezione Personale",
  search: "Esplora Giocatori e Mazzi",
  profile: "Il Mio Profilo",
};

export default function App() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [activeTab, setActiveTab] = useState("decks");
  const [selectedDeck, setSelectedDeck] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setChecking(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  if (checking) {
    return (
      <div className="login-wrap">
        <p style={{ color: "var(--muted)" }}>Caricamento ManaStat...</p>
      </div>
    );
  }

  if (!session) {
    return <LoginPage />;
  }

  return (
    <Layout
      activeTab={activeTab}
      onChangeTab={(tab) => {
        setActiveTab(tab);
        setSelectedDeck(null);
      }}
      userEmail={session.user?.email || ""}
      onLogout={() => supabase.auth.signOut()}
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
          onLogout={() => supabase.auth.signOut()}
        />
      ) : activeTab === "collection" ? (
        <CollectionPage userId={session.user.id} />
      ) : activeTab === "groups" ? (
        <GroupsPage userId={session.user.id} />
      ) : activeTab === "search" ? (
        <ExplorePage currentUserId={session.user.id} />
      ) : (
        <div className="card-panel">
          <h2 style={{ marginBottom: 8 }}>{PAGE_TITLES[activeTab]}</h2>
          <p style={{ color: "var(--muted)" }}>
            Accesso riuscito come <strong>{session.user?.email}</strong>. Questa sezione è pronta per essere popolata.
          </p>
        </div>
      )}
    </Layout>
  );
}