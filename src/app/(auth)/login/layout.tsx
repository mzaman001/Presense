import type { Metadata } from "next";
import { Daybreak } from "@/components/ui/Daybreak";
import "./login.css";

export const metadata: Metadata = {
  title: "Login — Presense",
  description: "Sign in to your Presense account.",
};

// The scene is drawn here, on the server, so /login ships no script for it.
export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="daybreak-page" data-sky="morning">
      <Daybreak skies={["morning"]} sun={false} />
      {children}
    </div>
  );
}
