/** Der Server stellt Meldungen einen Code in eckigen Klammern voran; der hilft hier niemandem. */
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message.replace(/^\[[a-z_]+\]\s*/, "") : "Das hat nicht geklappt.";
