export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production") {
    const { getSessionSecret } = await import("./lib/auth/session-token");
    const { otpSecret } = await import("./lib/auth/otp");
    getSessionSecret();
    otpSecret();
    if (!process.env.RESEND_API_KEY?.trim() || !process.env.EMAIL_FROM?.trim()) {
      throw new Error("Configure RESEND_API_KEY and EMAIL_FROM before starting production");
    }
  }
}
