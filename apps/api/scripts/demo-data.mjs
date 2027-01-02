/**
 * Jeu de données de **présentation** : un parc crédible, ascenseurs et portails,
 * avec des retards, un planning rempli et un backlog.
 *
 * Distinct de `seed.ts`, sur lequel tournent les e2e et qui doit rester minimal.
 * Passe par l'API HTTP d'un serveur déjà lancé : toutes les règles métier
 * s'appliquent, rien ne peut être écrit qui soit interdit à l'écran.
 *
 *   pnpm --filter @asc/api seed    # comptes de démonstration
 *   pnpm --filter @asc/api start   # dans un autre terminal
 *   pnpm --filter @asc/api demo
 *
 * Noms et adresses fictifs. Ne jamais lancer sur des données réelles.
 */

const API = process.env.API_URL ?? "http://127.0.0.1:3000";
const MARKER = "Les Terrasses du Parc";

let token = "";

async function call(method, path, body) {
  const response = await fetch(`${API}/api${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token === "" ? {} : { authorization: `Bearer ${token}` }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    throw new Error(`${method} ${path} → ${response.status} ${await response.text()}`);
  }
  return response.json();
}

function day(offset) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

/** Jour de la semaine en cours : 0 = lundi. */
function weekday(index) {
  const today = (new Date().getUTCDay() + 6) % 7;
  return day(index - today);
}

/**
 * `age` = jours depuis la prise d'effet du contrat ; `null` = sans contrat.
 * `location` = position donnée à la main : ces adresses n'existent pas.
 * `visited` = jours depuis la dernière visite avant reprise, si elle est connue.
 */
const SITES = [
  {
    name: MARKER,
    location: { latitude: 45.772, longitude: 4.853 },
    addressLine: "24 boulevard des Platanes",
    postalCode: "69006",
    city: "Lyon",
    age: 20,
    units: [
      ["elevator", "Ascenseur A", "2012-05-10", "2024-04-02"],
      ["elevator", "Ascenseur B", "2012-05-10", "2024-04-02"],
      ["gate", "Portail entrée", "2016-09-01", null],
    ],
  },
  {
    name: "Résidence Bellevue",
    location: { latitude: 45.76, longitude: 4.819 },
    addressLine: "7 montée des Carmes",
    postalCode: "69005",
    city: "Lyon",
    age: 50,
    units: [
      ["elevator", "Ascenseur principal", "1998-02-20", "2022-03-15"],
      ["gate", "Porte de garage sous-sol", "2019-11-05", null],
    ],
  },
  {
    name: "Le Carré Montplaisir",
    location: { latitude: 45.742, longitude: 4.87 },
    addressLine: "51 avenue des Frères",
    postalCode: "69008",
    city: "Lyon",
    age: 165,
    units: [
      ["gate", "Portail rue", "2014-06-18", null],
      ["gate", "Porte de garage nord", "2014-06-18", null],
    ],
  },
  {
    name: "Clinique des Alizés",
    location: { latitude: 45.772, longitude: 4.886 },
    addressLine: "3 rue de l'Industrie",
    postalCode: "69100",
    city: "Villeurbanne",
    age: 38,
    units: [
      ["elevator", "Monte-malades 1", "2009-01-12", "2023-10-09"],
      ["elevator", "Monte-malades 2", "2009-01-12", "2023-10-09"],
      ["gate", "Portail ambulances", "2021-02-01", null],
    ],
  },
  {
    // Repris d'un autre logiciel : ancien contrat, mais bien suivi.
    name: "Résidence du Belvédère",
    location: { latitude: 45.776, longitude: 4.829 },
    addressLine: "12 rue des Cordiers",
    postalCode: "69004",
    city: "Lyon",
    age: 400,
    visited: 12,
    units: [
      ["elevator", "Ascenseur nord", "2006-03-14", "2023-05-22"],
      ["gate", "Portail jardin", "2018-07-02", null],
    ],
  },
  {
    name: "Villa Hortense",
    location: { latitude: 45.775, longitude: 4.776 },
    addressLine: "18 chemin du Vallon",
    postalCode: "69130",
    city: "Écully",
    age: null,
    units: [["elevator", "Ascenseur privatif", null, null]],
  },
];

const SECTORS = [
  ["Lyon nord", ["69004", "69006", "69100"]],
  ["Lyon sud et ouest", ["69003", "69005", "69008", "69130"]],
];

/** Une habilitation périmée et une à renouveler, pour montrer les deux alertes. */
const TEAM = {
  "Claire Dupont": { isFieldWorker: false },
  "Marc Vidal": {
    phone: "06 00 00 00 41",
    sectors: ["Lyon nord"],
    workingDays: [1, 2, 3, 4, 5],
    startingPoint: "Dépôt de Villeurbanne",
    qualifications: [
      { name: "B2V", expiresOn: day(400) },
      { name: "H1V", expiresOn: day(35) },
    ],
  },
  "Sofia Mercier": {
    phone: "06 00 00 00 42",
    sectors: ["Lyon sud et ouest"],
    workingDays: [1, 2, 3, 4],
    startingPoint: "Dépôt de Villeurbanne",
    qualifications: [{ name: "B2V", expiresOn: day(-12) }],
  },
};

const BREAKDOWNS = [
  // [immeuble, appareil, description, criticité, technicien (null = à planifier), jour]
  [MARKER, "Ascenseur B", "Arrêt entre le 2e et le 3e", "entrapment", 0, 0],
  ["Résidence Bellevue", "Porte de garage sous-sol", "Bloquée à mi-course", "urgent", 1, 1],
  ["Clinique des Alizés", "Monte-malades 1", "Porte palière qui frotte au 1er", "normal", 0, 2],
  ["Le Carré Montplaisir", "Portail rue", "Cellule de sécurité désalignée", "urgent", null, null],
  [MARKER, "Portail entrée", "Télécommandes non reconnues", "normal", null, null],
];

const session = await call("POST", "/auth/login", {
  email: "dispatcher@ascenseur.test",
  password: "ascenseur-demo-2026",
});
token = session.accessToken;

await setUpTeam();

const existing = await call("GET", "/sites");
if (existing.items.some((site) => site.name === MARKER)) {
  process.stdout.write("Jeu de présentation déjà en place : rien à faire.\n");
  process.exit(0);
}

const technicians = (await call("GET", "/users")).items.filter(
  (user) => user.role === "technician",
);
const unitIds = new Map();
const syndic = await call("POST", "/customers", {
  name: "Régie Saint-Just",
  type: "managing_agent",
});

for (const [index, { age, visited, units, location, ...address }] of SITES.entries()) {
  const site = await call("POST", "/sites", { ...address, customerId: syndic.id });
  await call("PUT", `/sites/${site.id}/location`, location);
  const ids = [];
  for (const [equipmentType, reference, commissionedOn, lastStatutoryInspectionOn] of units) {
    const unit = await call("POST", "/units", {
      siteId: site.id,
      equipmentType,
      reference,
      commissionedOn,
      lastStatutoryInspectionOn,
      lastVisitBeforeTakeoverOn: visited === undefined ? null : day(-visited),
    });
    ids.push(unit.id);
    unitIds.set(`${address.name}/${reference}`, unit.id);
  }
  if (age !== null) {
    await call("POST", "/contracts", {
      reference: `CT-DEMO-${String(index + 1).padStart(3, "0")}`,
      type: index % 2 === 0 ? "extended" : "minimal",
      unitIds: ids,
      startsOn: day(-age),
    });
  }
}

for (const [site, unit, summary, priority, technician, dayIndex] of BREAKDOWNS) {
  const workOrder = await call("POST", "/work-orders", {
    unitId: unitIds.get(`${site}/${unit}`),
    summary,
    priority,
  });
  if (technician !== null) {
    await assign(workOrder.id, technician, dayIndex);
  }
}

// Les visites les plus proches sont déjà placées dans la semaine.
const visits = (await call("GET", "/work-orders?type=visit&status=new")).items
  .sort((left, right) => left.dueOn.localeCompare(right.dueOn))
  .slice(0, 5);
for (const [index, visit] of visits.entries()) {
  await assign(visit.id, index % technicians.length, index);
}

process.stdout.write(
  `Jeu de présentation créé : ${SITES.length} immeubles, ${unitIds.size} appareils.\n`,
);

/** Secteurs et fiches ; sans effet si des secteurs existent déjà. */
async function setUpTeam() {
  if ((await call("GET", "/sectors")).items.length > 0) {
    return;
  }
  const sectorIds = new Map();
  for (const [name, postalCodes] of SECTORS) {
    sectorIds.set(name, (await call("POST", "/sectors", { name, postalCodes })).id);
  }
  for (const user of (await call("GET", "/users")).items) {
    const profile = TEAM[user.name];
    if (profile !== undefined) {
      const { sectors = [], ...fields } = profile;
      await call("PATCH", `/users/${user.id}`, {
        ...fields,
        sectorIds: sectors.map((name) => sectorIds.get(name)),
      });
    }
  }
}

async function assign(id, technician, dayIndex) {
  await call("PATCH", `/work-orders/${id}/assignment`, {
    assignee: technicians[technician % technicians.length].id,
    scheduledOn: weekday(dayIndex),
  });
}
