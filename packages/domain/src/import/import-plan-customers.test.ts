import { describe, expect, it } from "vitest";
import { isoDate } from "../date/iso-date.js";
import type { Contact, Customer, Site } from "../entities.js";
import { suggestColumnMapping } from "./column-mapping.js";
import { parseCsv } from "./csv.js";
import type { CustomerAnswers } from "./customer-import-plan.js";
import { buildImportPlan } from "./import-plan.js";

/** Spec 015, R2 et R7 — client, gardien et accès dans le fichier du parc. */

const HEADER =
  "Réf immeuble;Immeuble;Adresse;CP;Ville;Repère;Code client;Client;Gardien;Tél gardien;Code d'accès";

function planOf(
  rows: readonly string[],
  {
    sites = [],
    customers = [],
    contacts = [],
    answers = {},
  }: {
    sites?: readonly Site[];
    customers?: readonly Customer[];
    contacts?: readonly Contact[];
    answers?: Partial<CustomerAnswers>;
  } = {},
) {
  const table = parseCsv([HEADER, ...rows].join("\n"));
  return buildImportPlan(
    table,
    suggestColumnMapping(table.headers),
    sites,
    [],
    isoDate("2027-01-01"),
    {
      customers,
      contacts,
      answers: { decisions: {}, defaultCustomerType: "managing_agent", ...answers },
    },
  );
}

/** Une ligne au 12 rue des Lilas ; chaque colonne utile reste surchargeable. */
function row({
  ref = "",
  unit = "Ascenseur A",
  clientRef = "",
  client = "",
  guardian = "",
  phone = "",
  access = "",
}: Partial<
  Record<"ref" | "unit" | "clientRef" | "client" | "guardian" | "phone" | "access", string>
> = {}): string {
  return [
    ...[ref, "Les Tilleuls", "12 rue des Lilas", "69003", "Lyon", unit],
    ...[clientRef, client, guardian, phone, access],
  ].join(";");
}

const DUPONT: Customer = {
  id: "customer-1",
  tenantId: "tenant-a",
  name: "Cabinet Dupont",
  type: "managing_agent",
  originRefs: ["CL-1"],
};

const TILLEULS: Site = {
  id: "site-1",
  tenantId: "tenant-a",
  customerId: null,
  name: "Les Tilleuls",
  addressLine: "12 rue des Lilas",
  postalCode: "69003",
  city: "Lyon",
  accessInfo: null,
  usualTechnicianId: null,
  originRefs: [],
};

describe("client de l'immeuble", () => {
  it("ne change rien à un fichier sans client", () => {
    const plan = planOf([row()]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers).toStrictEqual([]);
    expect(plan.sites[0]).toMatchObject({ customerKey: null, accessInfo: null, originRefs: [] });
  });

  it("rattache par la seule référence, sans nom", () => {
    const plan = planOf([row({ clientRef: "cl-1" })], { customers: [DUPONT] });

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers[0]?.existingId).toBe("customer-1");
    expect(plan.sites[0]?.customerKey).toBe(plan.customers[0]?.key);
  });

  it("refuse une référence inconnue sans nom", () => {
    const plan = planOf([row({ clientRef: "CL-9" })]);

    expect(plan.issues).toHaveLength(1);
    expect(plan.issues[0]?.message).toContain("CL-9");
  });

  it("trouve le nom d'une référence même s'il est écrit plus loin", () => {
    const plan = planOf([
      row({ clientRef: "CL-9" }),
      row({ unit: "Ascenseur B", clientRef: "CL-9", client: "Cabinet Martin" }),
    ]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers[0]?.name).toBe("Cabinet Martin");
  });

  it("donne son client à un immeuble déjà au parc qui n'en a pas", () => {
    const plan = planOf([row({ clientRef: "CL-1" })], { sites: [TILLEULS], customers: [DUPONT] });

    expect(plan.issues).toStrictEqual([]);
    expect(plan.sites[0]).toMatchObject({ existingId: "site-1", changed: true });
  });

  it("refuse de changer le client d'un immeuble déjà au parc", () => {
    const plan = planOf([row({ client: "Agence Martin" })], {
      sites: [{ ...TILLEULS, customerId: "customer-1" }],
      customers: [DUPONT],
    });

    expect(plan.issues).toHaveLength(1);
    expect(plan.issues[0]?.message).toContain("déjà rattaché");
    expect(plan.sites[0]?.changed).toBe(false);
  });

  it("refuse deux clients pour la même adresse", () => {
    const plan = planOf([
      row({ client: "Cabinet Martin" }),
      row({ unit: "Ascenseur B", client: "Foncia" }),
    ]);

    expect(plan.issues).toHaveLength(1);
    expect(plan.issues[0]).toMatchObject({ lineNumber: 3 });
  });

  it("pose une question par nom proche, pas une par ligne", () => {
    const plan = planOf(
      [
        row({ client: "Cabinet Dupond", guardian: "Mme Blanc" }),
        row({ unit: "Ascenseur B", client: "Cabinet Dupond" }),
      ],
      { customers: [DUPONT] },
    );

    expect(plan.matches).toHaveLength(1);
    expect(plan.issues).toHaveLength(1);
  });
});

describe("gardien et accès", () => {
  it("fait du gardien un contact de l'immeuble", () => {
    const plan = planOf([
      row({ guardian: "Mme Blanc", phone: "612345678" }),
      // Le client n'est écrit qu'à la deuxième ligne.
      row({ unit: "Ascenseur B", client: "Cabinet Martin", guardian: "Mme Blanc" }),
    ]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.contacts).toStrictEqual([
      {
        customerKey: plan.customers[0]?.key,
        siteKey: plan.sites[0]?.key,
        name: "Mme Blanc",
        role: "Gardien",
        email: null,
        phone: "0612345678",
      },
    ]);
  });

  it("refuse un gardien sans client", () => {
    expect(planOf([row({ guardian: "Mme Blanc" })]).issues).toHaveLength(1);
  });

  it("ne recrée pas un gardien déjà enregistré", () => {
    const plan = planOf([row({ guardian: "Mme Blanc", phone: "0612345678" })], {
      sites: [{ ...TILLEULS, customerId: "customer-1" }],
      customers: [DUPONT],
      contacts: [
        {
          id: "contact-1",
          tenantId: "tenant-a",
          customerId: "customer-1",
          siteId: "site-1",
          name: "Mme Blanc",
          role: "Gardienne",
          email: null,
          phone: "06 12 34 56 78",
        },
      ],
    });

    expect(plan.issues).toStrictEqual([]);
    expect(plan.contacts).toStrictEqual([]);
    expect(plan.keptContactCount).toBe(1);
    expect(plan.notices).toStrictEqual([]);
  });

  it("garde les deux accès d'une même adresse, sans répétition", () => {
    const plan = planOf([
      row({ access: "Bât A : 1234" }),
      row({ unit: "Ascenseur B", access: "Bât B : 5678" }),
      row({ unit: "Ascenseur C", access: "Bât A : 1234" }),
    ]);

    expect(plan.sites[0]?.accessInfo).toBe("Bât A : 1234\nBât B : 5678");
  });

  it("n'écrase pas un accès déjà saisi", () => {
    const plan = planOf([row({ access: "1234" })], {
      sites: [{ ...TILLEULS, accessInfo: "9999" }],
    });

    expect(plan.sites[0]).toMatchObject({ accessInfo: "9999", changed: false });
    // Ni l'un ni l'autre code : ils finiraient dans une capture d'écran.
    expect(plan.comparison.differences).toMatchObject([
      { field: "accessInfo", kind: "question", ours: null, written: null },
    ]);
  });

  it("conserve les références de l'immeuble sans les répéter", () => {
    const plan = planOf([row({ ref: "IM-7" }), row({ unit: "Ascenseur B", ref: "IM-7" })]);

    expect(plan.sites[0]?.originRefs).toStrictEqual(["IM-7"]);
  });
});
