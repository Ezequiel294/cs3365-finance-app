/** Turns an unparsed reason code into words (data-model.md reasons table). */
export function reasonText(reason: string | undefined): string {
  const [code, arg] = (reason ?? "").split(":");
  switch (code) {
    case "UNKNOWN_CARD":
      return `Card ending ${arg} isn't linked to an account. Add the card to an account, then try again.`;
    case "FIELD_MISSING":
      return `This email is missing its ${arg}. It can't be read.`;
    case "UNKNOWN_TYPE":
      return `This email is for a ${arg}, which the app doesn't record yet.`;
    case "NO_TEMPLATE":
      return "This email from your bank isn't a card alert the app can read.";
    default:
      return "This email could not be read.";
  }
}
