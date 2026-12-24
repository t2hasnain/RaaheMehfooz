import { KARACHI_AREAS, type VehicleType } from "@/lib/types";

const ALIASES: Record<number, string[]> = {
  0: ["north karachi", "surjani"],
  1: ["north nazimabad", "five star"],
  2: ["azizabad", "federal b area", "fb area"],
  3: ["gulshan", "gulshan-e-iqbal", "university road"],
  4: ["johar", "gulistan-e-johar"],
  5: ["nursery", "shahrah-e-faisal", "sharea faisal"],
  6: ["pechs", "tariq road"],
  7: ["saddar", "i.i. chundrigar", "chundrigar"],
  8: ["clifton", "boat basin"],
  9: ["dha", "defence"],
  10: ["korangi", "landhi"],
  11: ["malir", "model colony"],
  12: ["liaquatabad", "nazimabad"],
  13: ["site", "orangi", "orangi town", "manghopir"],
  14: ["lyari", "liyari", "agra taj", "agra tag", "bihar colony", "kharadar", "mauripur"],
  15: ["naya nazimabad", "naya nazmabad"],
};

const areaNames = KARACHI_AREAS.flatMap((area, index) =>
  [area.name.toLowerCase(), ...(ALIASES[index] || [])].map((name) => ({ name, index }))
).sort((a, b) => b.name.length - a.name.length);

function findArea(text: string): number | null {
  if (!text) return null;
  const match = areaNames.find(({ name }) => text.includes(name));
  return match ? match.index : null;
}

export function parseRouteIntent(
  question: string,
  currentOrigin: number,
  currentDestination: number,
  currentVehicle: VehicleType
) {
  const text = question.toLowerCase();
  if (!/(route|raasta|rasta|directions|way to|go from|travel from|jaon|jaoon)/i.test(text)) {
    return null;
  }

  const vehicle: VehicleType = /(bike|motorbike|motorcycle|70cc|125)/.test(text)
    ? "motorbike"
    : /\b(car|driving|drive)\b/.test(text)
    ? "car"
    : /\b(walk|walking|pedestrian)\b/.test(text)
    ? "walk"
    : currentVehicle;

  let matchedOrigin: number | null = null;
  let matchedDest: number | null = null;

  // Pattern 1: "... for/to <DEST> from <ORIGIN>" (e.g., "best route for naya nazmabad from liyari agra tag")
  const forFrom = text.match(/\b(?:for|to)\s+(.+?)\s+\bfrom\s+(.+?)(?:[?.!,]|$)/);
  if (forFrom) {
    matchedDest = findArea(forFrom[1]);
    matchedOrigin = findArea(forFrom[2]);
  }

  // Pattern 2: "... from <ORIGIN> to/for <DEST>"
  if (matchedOrigin === null && matchedDest === null) {
    const fromTo = text.match(/\bfrom\s+(.+?)\s+\b(?:to|for)\s+(.+?)(?:[?.!,]|$)/);
    if (fromTo) {
      matchedOrigin = findArea(fromTo[1]);
      matchedDest = findArea(fromTo[2]);
    }
  }

  // Pattern 3: "<ORIGIN> se/to <DEST>"
  if (matchedOrigin === null && matchedDest === null) {
    const seTo = text.match(/(.+?)\s+\b(?:se|to)\s+(.+?)(?:[?.!,]|$)/);
    if (seTo) {
      matchedOrigin = findArea(seTo[1]);
      matchedDest = findArea(seTo[2]);
    }
  }

  // Never silently substitute unrelated default areas if the user typed unrecognized places!
  if (matchedOrigin === null && matchedDest === null) {
    return null;
  }

  const originIdx = matchedOrigin ?? currentOrigin;
  const destIdx = matchedDest ?? currentDestination;
  if (originIdx === destIdx) return null;

  return { originIdx, destIdx, vehicle };
}
