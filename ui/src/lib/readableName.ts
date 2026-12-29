const NOISE: RegExp[] = [
  /\.(md|markdown|txt|html?|pdf|docx?|csv|json|png|jpe?g|webp|gif|svg|mp3|wav|mp4|mov)$/i,
  /^\d{4}-?\d{2}-?\d{2}[-_ ]+/,
  /^\d{4,6}[-_ ]+(?=\D)/,
  /^(wf|kb|n|task|t|abc|showroom)[-_](?=[a-z0-9])/i,
  /^\d{1,2}[-_ ]+(?=\D)/,
  /[-_ ]+(pi|t|run|task)?[-_ ]?(?=[0-9a-f]*\d)[0-9a-f]{6,}$/i,
  /[-_ ]+\d{4}-?\d{2}-?\d{2}$/,
];

/** Macht aus technischen Datei- und Ordnernamen einen lesbaren Titel. */
export function readableName(raw: string | null | undefined): string {
  const original = String(raw ?? "").trim();
  let name = original;
  for (let pass = 0; pass < 3; pass += 1) for (const pattern of NOISE) name = name.replace(pattern, "");
  name = name.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!/[a-zäöü]{2}/i.test(name)) return original;
  return name.charAt(0).toUpperCase() + name.slice(1);
}
