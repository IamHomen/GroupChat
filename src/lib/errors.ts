export function friendlyError(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  switch (code) {
    case "auth/email-already-in-use":
      return "That email is already registered.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password.";
    case "auth/weak-password":
      return "Password should be at least 6 characters.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many attempts. Try again later.";
    case "permission-denied":
      return "You don't have permission to do that.";
  }
  return e instanceof Error ? e.message : "Something went wrong.";
}
