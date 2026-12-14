/** Plain-language text for the error codes the server puts in ?error= after a sign-in. */
export const SIGN_IN_ERRORS: Record<string, string> = {
  registration_closed: "This server isn't accepting new accounts right now.",
  invite_required: "You need an invite to create an account here. Ask the person who runs this server for an invite link.",
  invite_invalid: "That invite link has expired or has already been used. Ask for a new one.",
  account_disabled: "This account has been disabled. Contact the person who runs this server.",
  login_in_use: "That sign-in is already connected to a different account.",
  unknown_provider: "That sign-in option isn't available on this server.",
  sign_in_failed: "Sign-in didn't complete. Please try again.",
};

export function signInErrorText(code: string | undefined): string | null {
  if (!code) {
    return null;
  }
  return SIGN_IN_ERRORS[code] ?? SIGN_IN_ERRORS["sign_in_failed"]!;
}
