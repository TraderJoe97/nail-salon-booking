import { signIn } from "@/lib/auth";
import { Sparkles } from "lucide-react";

export default function AdminLoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-3xl border border-[#eadfe1] bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#9e4f5e] text-white">
          <Sparkles className="h-6 w-6" />
        </div>
        <h1 className="font-serif-editorial mt-4 text-2xl font-semibold text-[#231b1c]">
          Studio Owner Sign-In
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[#6c5b5e]">
          Sign in with your allowlisted Google account to manage bookings, approve EFT Proofs of
          Payment, and sync appointments with Google Calendar.
        </p>

        <form
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/admin" });
          }}
          className="mt-6"
        >
          <button
            type="submit"
            className="w-full rounded-xl bg-[#9e4f5e] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#843e4c]"
          >
            Continue with Google
          </button>
        </form>
      </div>
    </div>
  );
}
