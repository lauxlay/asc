import { describe, expect, it } from "vitest";
import type { Contact, Customer } from "../entities.js";
import { parseCsv } from "./csv.js";
import {
  buildCustomerImportPlan,
  type CustomerAnswers,
  NO_CUSTOMER_ANSWERS,
} from "./customer-import-plan.js";
import { suggestCustomerColumnMapping } from "./customer-mapping.js";

/** Spec 015 — plan d'import des clients et contacts. */

const HEADER = "Code client;Client;Type;Contact;Fonction;E-mail;Téléphone";

function planOf(
  rows: readonly string[],
  {
    customers = [],
    contacts = [],
    answers = {},
    header = HEADER,
  }: {
    customers?: readonly Customer[];
    contacts?: readonly Contact[];
    answers?: Partial<CustomerAnswers>;
    header?: string;
  } = {},
) {
  const table = parseCsv([header, ...rows].join("\n"));
  return buildCustomerImportPlan(
    table,
    suggestCustomerColumnMapping(table.headers),
    customers,
    contacts,
    { ...NO_CUSTOMER_ANSWERS, ...answers },
  );
}

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: "customer-1",
    tenantId: "tenant-a",
    name: "Cabinet Dupont",
    type: "managing_agent",
    originRefs: [],
    ...overrides,
  };
}

function makeContact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: "contact-1",
    tenantId: "tenant-a",
    customerId: "customer-1",
    siteId: null,
    name: "Léa Roux",
    role: "Gestionnaire",
    email: null,
    phone: "0601020304",
    ...overrides,
  };
}

describe("plan nominal", () => {
  it("crée un client, sa référence et son contact", () => {
    const plan = planOf([
      "CL-1;Cabinet Dupont;Syndic;Léa Roux;Gestionnaire;lea@exemple.test;0601020304",
    ]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers).toStrictEqual([
      {
        key: "ref:cl-1",
        existingId: null,
        name: "Cabinet Dupont",
        type: "managing_agent",
        originRefs: ["CL-1"],
        changed: false,
      },
    ]);
    expect(plan.contacts).toStrictEqual([
      {
        customerKey: "ref:cl-1",
        siteKey: null,
        name: "Léa Roux",
        role: "Gestionnaire",
        email: "lea@exemple.test",
        phone: "0601020304",
      },
    ]);
  });

  it("regroupe les contacts d'un même client", () => {
    const plan = planOf([
      "CL-1;Cabinet Dupont;Syndic;Léa Roux;;;",
      "CL-1;Cabinet Dupont;;Paul Petit;;;",
    ]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers).toHaveLength(1);
    expect(plan.contacts.map((contact) => contact.name)).toStrictEqual(["Léa Roux", "Paul Petit"]);
  });

  it("accepte un client sans contact ni référence", () => {
    const plan = planOf(["Le Grand Hôtel;Hôtel"], { header: "Nom;Type" });

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers[0]).toMatchObject({ type: "business", originRefs: [] });
    expect(plan.contacts).toStrictEqual([]);
  });
});

describe("erreurs de fichier et de ligne", () => {
  it("exige la colonne du nom", () => {
    expect(planOf(["a"], { header: "Inconnue" }).issues).toStrictEqual([
      { lineNumber: null, message: "Colonne obligatoire non affectée : nom du client" },
    ]);
  });

  it("refuse un fichier sans donnée", () => {
    expect(planOf([]).issues[0]?.message).toContain("aucune ligne");
  });

  it("rend toutes les erreurs avec leur ligne", () => {
    const plan = planOf([";;Syndic;;;;", "CL-2;Cabinet Martin;Notaire;;;;"]);

    expect(plan.issues.map((issue) => issue.lineNumber)).toStrictEqual([2, 3]);
    expect(plan.issues[1]?.message).toContain("Notaire");
  });
});

/** R3 — reconnaître un client. */
describe("reconnaissance d'un client", () => {
  it("retrouve un client par sa référence, et demande une fois quel nom garder", () => {
    const plan = planOf(["CL-1;Dupont et Associés;;;;;", "cl-1;Dupont et Associés;;;;;"], {
      customers: [makeCustomer({ originRefs: ["CL-1"] })],
    });

    expect(plan.issues).toHaveLength(1);
    expect(plan.customers).toHaveLength(1);
    expect(plan.customers[0]).toMatchObject({
      existingId: "customer-1",
      name: "Cabinet Dupont",
      changed: false,
    });
    expect(plan.comparison.differences).toMatchObject([
      { field: "customerName", ours: "Cabinet Dupont", written: "Dupont et Associés" },
    ]);
  });

  it("retrouve un client par son nom exact et lui donne sa référence", () => {
    const plan = planOf(["CL-1;CABINET  DUPONT;;;;;"], { customers: [makeCustomer()] });

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers[0]).toMatchObject({
      existingId: "customer-1",
      originRefs: ["CL-1"],
      changed: true,
    });
  });

  it("bloque sur un nom proche tant que l'utilisateur n'a pas répondu", () => {
    const plan = planOf(["CL-1;Cabinet Dupond;Syndic;Léa Roux;;;"], {
      customers: [makeCustomer()],
    });

    expect(plan.matches).toStrictEqual([
      {
        key: "ref:cl-1",
        name: "Cabinet Dupond",
        originRef: "CL-1",
        lineNumber: 2,
        candidates: [
          { name: "Cabinet Dupont", decision: { kind: "existing", customerId: "customer-1" } },
        ],
        decision: null,
      },
    ]);
    expect(plan.issues).toHaveLength(1);
    expect(plan.issues[0]).toMatchObject({ lineNumber: 2 });
    expect(plan.contacts).toStrictEqual([]);
  });

  it("rapproche quand l'utilisateur dit que c'est le même", () => {
    const plan = planOf(["CL-1;Cabinet Dupond;Syndic;Léa Roux;;;"], {
      customers: [makeCustomer()],
      answers: { decisions: { "ref:cl-1": { kind: "existing", customerId: "customer-1" } } },
    });

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers).toHaveLength(1);
    expect(plan.customers[0]).toMatchObject({
      existingId: "customer-1",
      name: "Cabinet Dupont",
      originRefs: ["CL-1"],
    });
    expect(plan.contacts[0]?.customerKey).toBe(plan.customers[0]?.key);
    // La question reste affichée avec sa réponse : on peut changer d'avis.
    expect(plan.matches).toHaveLength(1);
  });

  it("crée un client distinct quand l'utilisateur dit que c'en est un autre", () => {
    const plan = planOf(["CL-1;Cabinet Dupond;Syndic;;;;"], {
      customers: [makeCustomer()],
      answers: { decisions: { "ref:cl-1": { kind: "create" } } },
    });

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers[0]).toMatchObject({ existingId: null, name: "Cabinet Dupond" });
  });

  it("compare aussi les lignes du fichier entre elles", () => {
    const rows = [
      "CL-1;Cabinet Dupont;Syndic;;;;",
      "CL-7;Dupont SARL;Syndic;;;;",
      "CL-7;Dupont SARL;Syndic;Paul Petit;;;",
    ];

    const asked = planOf(rows);
    expect(asked.matches[0]?.candidates).toStrictEqual([
      { name: "Cabinet Dupont", decision: { kind: "planned", key: "ref:cl-1" } },
    ]);

    const merged = planOf(rows, {
      answers: { decisions: { "ref:cl-7": { kind: "planned", key: "ref:cl-1" } } },
    });
    expect(merged.issues).toStrictEqual([]);
    expect(merged.customers).toHaveLength(1);
    expect(merged.notices).toStrictEqual([]);
    // Les deux numéros restent : le fichier des contrats citera l'un ou l'autre.
    expect(merged.customers[0]?.originRefs).toStrictEqual(["CL-1", "CL-7"]);
  });

  it("demande aussi pour un même nom sous deux références", () => {
    const plan = planOf(["CL-1;Foncia;Syndic;;;;", "CL-2;Foncia;Syndic;;;;"]);

    expect(plan.matches).toHaveLength(1);
    expect(plan.issues).toHaveLength(1);
  });

  it("ignore une réponse qui vise un client non proposé (R10)", () => {
    const plan = planOf(["CL-1;Cabinet Dupond;Syndic;;;;"], {
      customers: [makeCustomer()],
      answers: {
        decisions: { "ref:cl-1": { kind: "existing", customerId: "client-d-un-autre-tenant" } },
      },
    });

    expect(plan.matches[0]?.decision).toBeNull();
    expect(plan.issues).toHaveLength(1);
  });
});

/** R5 — type du client. */
describe("type du client", () => {
  it("bloque une seule fois quand le type manque", () => {
    const plan = planOf(["CL-1;Cabinet Dupont;;;;;", "CL-2;Cabinet Martin;;;;;"]);

    expect(plan.untypedCustomerCount).toBe(2);
    expect(plan.issues).toStrictEqual([
      { lineNumber: null, message: "2 client(s) sans type : choisissez-le ci-dessus" },
    ]);
  });

  it("applique le type choisi aux seuls clients qui n'en ont pas", () => {
    const plan = planOf(["CL-1;Cabinet Dupont;;;;;", "CL-2;M. Martin;Particulier;;;;"], {
      answers: { defaultCustomerType: "managing_agent" },
    });

    expect(plan.issues).toStrictEqual([]);
    expect(plan.customers.map((customer) => customer.type)).toStrictEqual([
      "managing_agent",
      "individual",
    ]);
  });

  it("refuse deux types pour un même client", () => {
    const plan = planOf(["CL-1;Cabinet Dupont;Syndic;;;;", "CL-1;Cabinet Dupont;Copropriété;;;;"]);

    expect(plan.issues).toHaveLength(1);
    expect(plan.issues[0]).toMatchObject({ lineNumber: 3 });
  });

  it("ne change pas sans accord le type d'un client déjà enregistré", () => {
    const plan = planOf([";Cabinet Dupont;Particulier;;;;"], { customers: [makeCustomer()] });

    expect(plan.issues).toHaveLength(1);
    expect(plan.customers[0]).toMatchObject({ type: "managing_agent", changed: false });
  });
});

/** R6 — contacts. */
describe("contacts", () => {
  it("réunit deux lignes de la même personne et complète ses coordonnées", () => {
    const plan = planOf([
      "CL-1;Cabinet Dupont;Syndic;Léa Roux;Gestionnaire;;06 01 02 03 04",
      "CL-1;Cabinet Dupont;Syndic;LEA ROUX;;lea@exemple.test;0601020304",
    ]);

    expect(plan.issues).toStrictEqual([]);
    expect(plan.contacts).toHaveLength(1);
    expect(plan.contacts[0]).toMatchObject({
      role: "Gestionnaire",
      email: "lea@exemple.test",
      phone: "06 01 02 03 04",
    });
  });

  it("refuse deux téléphones différents pour la même personne", () => {
    const plan = planOf([
      "CL-1;Cabinet Dupont;Syndic;Léa Roux;;;0601020304",
      "CL-1;Cabinet Dupont;Syndic;Léa Roux;;;0699999999",
    ]);

    expect(plan.issues).toHaveLength(1);
    expect(plan.issues[0]).toMatchObject({ lineNumber: 3 });
  });

  it("ne change pas sans accord un contact déjà enregistré", () => {
    const plan = planOf([";Cabinet Dupont;;Léa Roux;;;0699999999"], {
      customers: [makeCustomer()],
      contacts: [makeContact()],
    });

    expect(plan.issues).toHaveLength(1);
    expect(plan.contacts).toStrictEqual([]);
    expect(plan.updatedContacts).toStrictEqual([]);
    expect(plan.keptContactCount).toBe(1);
  });

  it("nomme d'après le client des coordonnées sans personne", () => {
    const plan = planOf(["CL-1;Cabinet Dupont;Syndic;;;accueil@exemple.test;"]);

    expect(plan.contacts[0]).toMatchObject({ name: "Cabinet Dupont", role: "Standard" });
  });

  it("donne un rôle neutre quand le fichier n'en dit rien", () => {
    expect(planOf(["CL-1;Cabinet Dupont;Syndic;Léa Roux;;;"]).contacts[0]?.role).toBe("Contact");
  });

  it("rend le zéro qu'Excel a effacé, et lui seul", () => {
    const plan = planOf([
      "CL-1;Cabinet Dupont;Syndic;A;;;612345678",
      "CL-1;Cabinet Dupont;Syndic;B;;;+33 6 12 34 56 78",
    ]);

    expect(plan.contacts.map((contact) => contact.phone)).toStrictEqual([
      "0612345678",
      "+33 6 12 34 56 78",
    ]);
  });
});
