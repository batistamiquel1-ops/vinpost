import { Vehicle } from "./types";

const hooks = [
  "Worth a look if this fits what you're shopping for.",
  "Solid option if you're looking for something practical.",
  "Clean choice with the miles and price right up front.",
  "Simple, useful, and ready for someone to come check out.",
  "If you've been watching for one like this, this one is worth checking out.",
  "Not trying to overcomplicate it - here are the details up front.",
  "Good one to come put eyes on if the price and miles line up for you.",
  "Clean info up front so you can decide quick.",
  "This one makes sense if the price, miles, and style line up for you."
];

function pick(options: string[], seed: number, offset: number) {
  return options[(seed + offset) % options.length];
}

function title(vehicle: Vehicle) {
  return [vehicle.year, vehicle.make, vehicle.model, vehicle.trim].filter(Boolean).join(" ");
}

function formatMoney(value: string) {
  const cleaned = value.replace(/[^\d.]/g, "");
  if (!cleaned) return "Contact for price";
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount <= 0) return "Contact for price";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(amount);
}

function formatMiles(value: string) {
  const cleaned = value.replace(/[^\d]/g, "");
  if (!cleaned) return "Ask for mileage";
  const miles = Number(cleaned);
  if (!Number.isFinite(miles) || miles <= 0) return "Ask for mileage";
  return `${new Intl.NumberFormat("en-US").format(miles)} miles`;
}

function publicText(value: string) {
  return value
    .replace(/\b(Fort Wayne|Goshen|Warsaw|Larwill)\b/gi, "")
    .replace(/\b\d{3,6}\s+[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){0,5}\s+(?:Rd|Road|St|Street|Ave|Avenue|Blvd|Boulevard|Dr|Drive|Ln|Lane|Way|Ct|Court)\b/gi, "")
    .replace(/\b(guaranteed approval|bad credit guaranteed|everyone approved|no credit no problem guaranteed|hurry before it's gone|hurry before it is gone|won't last long|easy to shop|real look in person|clear info and a straight answer)\b/gi, "")
    .replace(/[ \t]+,/g, ",")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function vehicleDetailLine(vehicle: Vehicle, seed: number) {
  const details = [
    vehicle.exteriorColor && `${vehicle.exteriorColor} exterior`,
    vehicle.interiorColor && `${vehicle.interiorColor} interior`,
    vehicle.engine,
    vehicle.transmission,
    vehicle.drivetrain,
    vehicle.fuelType
  ].filter(Boolean);

  if (vehicle.description) {
    return publicText(vehicle.description).slice(0, 230);
  }

  if (details.length) {
    const first = details.slice(seed % 2, seed % 2 + 3);
    const chosen = first.length ? first : details.slice(0, 3);
    return publicText(`This ${title(vehicle) || "vehicle"} has ${chosen.join(", ")}.`);
  }

  return "";
}

export function generatePost(vehicle: Vehicle) {
  const seed = vehicle.generationCount + title(vehicle).length + vehicle.vin.length;
  const lines = [
    title(vehicle) || "Vehicle available",
    "",
    pick(hooks, seed, 0),
    vehicleDetailLine(vehicle, seed),
    "",
    `Price: ${formatMoney(vehicle.price)}`,
    `Mileage: ${formatMiles(vehicle.mileage)}`,
    vehicle.stockNumber ? `Stock #: ${vehicle.stockNumber}` : "",
    "",
    "Available through 24/7 Cars.",
    "Ask for Miquel.",
    "",
    "Call or text: 260-515-1799"
  ];

  return lines.filter((line, index, arr) => line || arr[index - 1] !== "").join("\n").trim();
}
