import { Card } from "@/components/design-system";
import { logout } from "../actions";
export default function Logout() {
  return (
    <Card as="section" className="auth">
      <h1>Sign out?</h1>
      <form action={logout}>
        <button>Sign out</button>
      </form>
    </Card>
  );
}
