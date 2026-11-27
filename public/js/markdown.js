function oneLine(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function descriptionText(value) {
  return String(value || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}
export function buildMarkdown({ arrestee, agencyFormat, charges, description }) {
  const who = oneLine(arrestee);
  const story = descriptionText(description);
  const lines = [
    who ? `**Arrestee:** ${who}` : "**Arrestee:**",
    agencyFormat ? `**Agency:** ${agencyFormat}` : "**Agency:**",
    "**Charges:**",
  ];

  for (const charge of charges || []) {
    const suffix = charge.abbr ? ` (${charge.abbr})` : "";
    lines.push(`- § ${charge.code} - ${charge.name}${suffix}`);
  }

  lines.push(story ? `**Description:** ${story}` : "**Description:**");
  lines.push("**Evidence:**");
  return lines.join("\n");
}

export function copyBlockReason({ arrestee, charges, description }) {
  const missing = [];
  if (!String(arrestee || "").trim()) missing.push("arrestee");
  if (!charges || charges.length === 0) missing.push("charges");
  if (!String(description || "").trim()) missing.push("description");
  return missing;
}
