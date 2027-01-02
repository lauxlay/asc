import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { CommandPalette } from "@/components/command-palette";
import { OfflineBanner } from "@/components/offline-banner";
import { PwaUpdatePrompt } from "@/components/pwa-update-prompt";
import { getSession, signOut, useSession } from "@/lib/auth";
import { CompliancePage } from "@/pages/compliance-page";
import { ContractDetailPage } from "@/pages/contract-detail-page";
import { ContractsPage } from "@/pages/contracts-page";
import { CustomerDetailPage } from "@/pages/customer-detail-page";
import { CustomersPage } from "@/pages/customers-page";
import { ImportPage } from "@/pages/import-page";
import { LoginPage } from "@/pages/login-page";
import { MapPage, readMapSearch } from "@/pages/map-page";
import { PlanningPage } from "@/pages/planning-page";
import { SiteDetailPage } from "@/pages/site-detail-page";
import { SitesPage } from "@/pages/sites-page";
import { TeamMemberPage } from "@/pages/team-member-page";
import { TeamPage } from "@/pages/team-page";
import { WorkOrderDetailPage } from "@/pages/work-order-detail-page";
import { WorkOrderNewPage } from "@/pages/work-order-new-page";
import { WorkOrdersPage } from "@/pages/work-orders-page";

/**
 * Routes du back-office, définies en code plutôt qu'en fichiers : pas d'étape
 * de génération à faire tourner en CI pour trois routes.
 *
 * Les gardes lisent la session via `getSession()`, jamais via un état React —
 * `beforeLoad` s'exécute avant le rendu, un état serait en retard d'un tour.
 */

const rootRoute = createRootRoute({ component: RootLayout });

function RootLayout(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col">
      <OfflineBanner />
      <Outlet />
      <PwaUpdatePrompt />
    </div>
  );
}

/** Tout ce qui vit sous cette route exige une session. */
const authenticatedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "authenticated",
  beforeLoad: ({ location }) => {
    if (getSession() === null) {
      throw redirect({ to: "/login", search: { redirect: location.href } });
    }
  },
  component: AuthenticatedLayout,
});

const NAV_ITEMS = [
  { to: "/parc", label: "Parc" },
  { to: "/carte", label: "Carte" },
  { to: "/clients", label: "Clients" },
  { to: "/contrats", label: "Contrats" },
  { to: "/ot", label: "OT" },
  { to: "/conformite", label: "Conformité" },
  { to: "/import", label: "Import" },
  { to: "/equipe", label: "Équipe" },
] as const;

/** L'écran courant se lit dans la barre : après une interruption, on sait où on est. */
const NAV = {
  className:
    "shrink-0 px-2.5 py-3 text-[1.0625rem] text-white hover:underline underline-offset-4 focus-visible:outline-[var(--color-brand)]",
  activeProps: { className: "font-bold shadow-[inset_0_-4px_0_var(--color-brand)]" },
} as const;

const PLANNING_ACTIVE = { exact: true, includeSearch: false } as const;

function AuthenticatedLayout(): React.JSX.Element {
  const session = useSession();

  return (
    <>
      <header className="bg-[var(--color-ink)] text-white">
        <div className="mx-auto flex max-w-[92rem] flex-wrap items-center gap-x-6 px-4 lg:flex-nowrap lg:px-8">
          <span className="py-3 font-display text-2xl leading-none font-extrabold">Ascenseur</span>
          <nav
            aria-label="Navigation principale"
            className="order-last flex w-full items-center overflow-x-auto lg:order-none lg:w-auto lg:flex-1"
          >
            {/* Accueil à part : son lien remet la semaine courante, et il ne doit
                être actif que sur lui-même, pas sur toutes les routes. */}
            <Link to="/" search={{ semaine: undefined }} activeOptions={PLANNING_ACTIVE} {...NAV}>
              Planning
            </Link>
            {NAV_ITEMS.map((item) => (
              <Link key={item.to} to={item.to} {...NAV}>
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-4">
            <span data-testid="session-email" className="hidden text-sm text-[#d3d6da] sm:inline">
              {session?.user.email}
            </span>
            <button
              type="button"
              onClick={() => {
                signOut();
                void router.navigate({ to: "/login", search: { redirect: undefined } });
              }}
              className="min-h-11 text-sm whitespace-nowrap hover:underline focus-visible:outline-[var(--color-brand)]"
            >
              Se déconnecter
            </button>
          </div>
        </div>
      </header>
      {/* Élargi au lot L1.7 : le planning porte sept colonnes de jours plus
          une colonne de techniciens, et 1024 pixels ne suffisaient plus. */}
      <main className="mx-auto w-full max-w-[92rem] flex-1 px-4 py-7 lg:px-8">
        <Outlet />
      </main>
      {/* Montée sous la garde d'authentification : elle cherche dans le tenant
          de la session, elle n'a rien à faire sur l'écran de connexion. */}
      <CommandPalette />
    </>
  );
}

/**
 * Le planning est la page d'accueil, pas un module (`07-principes-ux.md`,
 * règle 1). La semaine affichée vit dans l'URL : un planning se partage par
 * lien, et l'état survit à un rechargement (règle 3).
 */
const planningRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/",
  validateSearch: (search: Record<string, unknown>) => ({
    semaine: typeof search.semaine === "string" ? search.semaine : undefined,
  }),
  component: PlanningRoute,
});

function PlanningRoute(): React.JSX.Element {
  const { semaine } = planningRoute.useSearch();
  return <PlanningPage week={semaine} />;
}

const sitesRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/parc",
  component: SitesPage,
});

const mapRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/carte",
  validateSearch: readMapSearch,
  component: MapRoute,
});

function MapRoute(): React.JSX.Element {
  return <MapPage search={mapRoute.useSearch()} />;
}

const siteDetailRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/sites/$siteId",
  component: SiteDetailPage,
});

const customersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/clients",
  component: CustomersPage,
});

const customerDetailRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/clients/$customerId",
  component: CustomerDetailPage,
});

const contractsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/contrats",
  component: ContractsPage,
});

const contractDetailRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/contrats/$contractId",
  component: ContractDetailPage,
});

const workOrdersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/ot",
  component: WorkOrdersPage,
});

/** Déclarée avant la route dynamique : « nouveau » n'est pas un identifiant. */
const workOrderNewRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/ot/nouveau",
  component: WorkOrderNewPage,
});

const workOrderDetailRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/ot/$workOrderId",
  component: WorkOrderDetailPage,
});

const complianceRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/conformite",
  component: CompliancePage,
});

const importRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/import",
  component: ImportPage,
});

const teamRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/equipe",
  component: TeamPage,
});

const teamMemberRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/equipe/$memberId",
  component: TeamMemberPage,
});

/** Ancienne adresse de la page, gardée pour les favoris. */
const usersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/utilisateurs",
  beforeLoad: () => {
    throw redirect({ to: "/equipe" });
  },
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  beforeLoad: () => {
    if (getSession() !== null) {
      throw redirect({ to: "/", search: { semaine: undefined } });
    }
  },
  component: LoginPage,
});

const routeTree = rootRoute.addChildren([
  authenticatedRoute.addChildren([
    planningRoute,
    sitesRoute,
    mapRoute,
    siteDetailRoute,
    customersRoute,
    customerDetailRoute,
    contractsRoute,
    contractDetailRoute,
    workOrdersRoute,
    workOrderNewRoute,
    workOrderDetailRoute,
    complianceRoute,
    importRoute,
    teamRoute,
    teamMemberRoute,
    usersRoute,
  ]),
  loginRoute,
]);

export const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
