export const agencies = [
  {
    id: "pit",
    name: "Pursuit Intervention Team",
    shortName: "PIT",
    logo: "/assets/pit.png",
    accent: "#e4e8ee",
    discordFormat: "<:pit:1323111232818905171> PIT",
  },
  {
    id: "cbi",
    name: "Concord Bureau of Investigation",
    shortName: "CBI",
    logo: "/assets/cbi.png",
    accent: "#7aa2ff",
    discordFormat: "<:cbi:1261600832906858558> CBI",
  },
  {
    id: "fws",
    name: "Fish & Wildlife Service",
    shortName: "FWS",
    logo: "/assets/fws.png",
    accent: "#e0a03a",
    discordFormat: "<:cfws:1128065873022820453> FWS",
  },
  {
    id: "cang",
    name: "Concord Air National Guard",
    shortName: "CANG",
    logo: "/assets/cang.png",
    accent: "#ef6d68",
    discordFormat: "<:cang:1353168128611450940> CANG",
  },
  {
    id: "cjou",
    name: "Concord Joint Operations Unit",
    shortName: "CJOU",
    logo: "/assets/cjou.png",
    accent: "#0022d0",
    discordFormat: "<:cjou:1576955953880760430> CJOU",
  },
];

export function agencyById(id) {
  return agencies.find((agency) => agency.id === id) || null;
}

export function defaultAgency() {
  return agencies[0];
}

export function inkFor(hex) {
  const value = Number.parseInt(String(hex || "").replace("#", ""), 16);
  if (!Number.isFinite(value)) return "#141416";
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  const linear = (channel) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(channels[0]) + 0.7152 * linear(channels[1]) + 0.0722 * linear(channels[2]);
  return luminance > 0.2 ? "#141416" : "#f4f5f6";
}
