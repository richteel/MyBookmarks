import { LocationProvider, Route, Router } from "preact-iso";
import { Layout, RequireSignIn } from "./components/Layout";
import { Account } from "./pages/Account";
import { Admin } from "./pages/Admin";
import { DevSignIn } from "./pages/DevSignIn";
import { Help } from "./pages/Help";
import { Home } from "./pages/Home";
import { Landing } from "./pages/Landing";
import { Invite } from "./pages/Invite";
import { NotFound } from "./pages/NotFound";
import { Privacy, Terms } from "./pages/Legal";
import { Settings } from "./pages/Settings";
import { ExportPage } from "./transfer/ExportPage";
import { DuplicatesPage } from "./bookmarks/DuplicatesPage";
import { AddPage } from "./bookmarks/AddPage";
import { ImportPage } from "./transfer/ImportPage";
import { SignIn } from "./pages/SignIn";
import { SessionProvider, useSession } from "./session";

const Protected = (Page: () => preact.JSX.Element | null, admin = false) =>
  function ProtectedPage() {
    return (
      <RequireSignIn admin={admin}>
        <Page />
      </RequireSignIn>
    );
  };

const ProtectedHome = Protected(Home);

/** Signed-out visitors see what MyBookmarks is; everyone else gets their bookmarks. */
function HomePage() {
  const { session } = useSession();
  return session.status === "signedOut" ? <Landing /> : <ProtectedHome />;
}
const AccountPage = Protected(Account);
const AdminPage = Protected(Admin, true);
const SettingsPage = Protected(Settings);
const ImportRoute = Protected(ImportPage);
const ExportRoute = Protected(ExportPage);
const DuplicatesRoute = Protected(DuplicatesPage);
const AddRoute = Protected(AddPage);

export function App() {
  return (
    // Links to /api/... are real page loads (sign-in redirects), so the router must not intercept them.
    <LocationProvider scope={/^\/(?!api\/)/}>
      <SessionProvider>
        <Layout>
          <Router>
            <Route path="/" component={HomePage} />
            <Route path="/signin" component={SignIn} />
            <Route path="/signin/dev" component={DevSignIn} />
            <Route path="/invite/:code" component={Invite} />
            <Route path="/account" component={AccountPage} />
            <Route path="/admin" component={AdminPage} />
            <Route path="/settings" component={SettingsPage} />
            <Route path="/privacy" component={Privacy} />
            <Route path="/terms" component={Terms} />
            <Route path="/help" component={Help} />
            <Route path="/import" component={ImportRoute} />
            <Route path="/export" component={ExportRoute} />
            <Route path="/duplicates" component={DuplicatesRoute} />
            <Route path="/add" component={AddRoute} />
            <Route default component={NotFound} />
          </Router>
        </Layout>
      </SessionProvider>
    </LocationProvider>
  );
}
