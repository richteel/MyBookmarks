import { LocationProvider, Route, Router } from "preact-iso";
import { Layout, RequireSignIn } from "./components/Layout";
import { Account } from "./pages/Account";
import { Admin } from "./pages/Admin";
import { DevSignIn } from "./pages/DevSignIn";
import { Home } from "./pages/Home";
import { Invite } from "./pages/Invite";
import { NotFound } from "./pages/NotFound";
import { Settings } from "./pages/Settings";
import { SignIn } from "./pages/SignIn";
import { SessionProvider } from "./session";

const Protected = (Page: () => preact.JSX.Element | null, admin = false) =>
  function ProtectedPage() {
    return (
      <RequireSignIn admin={admin}>
        <Page />
      </RequireSignIn>
    );
  };

const HomePage = Protected(Home);
const AccountPage = Protected(Account);
const AdminPage = Protected(Admin, true);
const SettingsPage = Protected(Settings);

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
            <Route default component={NotFound} />
          </Router>
        </Layout>
      </SessionProvider>
    </LocationProvider>
  );
}
