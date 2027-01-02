import { type DynamicModule, Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth/auth.controller.js";
import { AuthService } from "./auth/auth.service.js";
import { JwtAuthGuard } from "./auth/jwt-auth.guard.js";
import { DomainExceptionFilter } from "./common/domain-exception.filter.js";
import {
  CONTACT_REPOSITORY,
  CONTRACT_REPOSITORY,
  CUSTOMER_REPOSITORY,
  GEOCODER,
  IMPORT_RUN_REPOSITORY,
  PLACEMENT_REPOSITORY,
  SECTOR_REPOSITORY,
  SITE_REPOSITORY,
  UNIT_REPOSITORY,
  USER_REPOSITORY,
  WORK_ORDER_REPOSITORY,
} from "./common/tokens.js";
import { API_CONFIG, type ApiConfig } from "./config/env.js";
import { HealthController } from "./health/health.controller.js";
import { ComplianceController } from "./modules/compliance/compliance.controller.js";
import { ComplianceService } from "./modules/compliance/compliance.service.js";
import { ContactsController } from "./modules/contacts/contacts.controller.js";
import { ContactsService } from "./modules/contacts/contacts.service.js";
import { JsonContactRepository } from "./modules/contacts/json-contact.repository.js";
import { ContractImportController } from "./modules/contract-import/contract-import.controller.js";
import { ContractImportService } from "./modules/contract-import/contract-import.service.js";
import { ContractsController } from "./modules/contracts/contracts.controller.js";
import { ContractsService } from "./modules/contracts/contracts.service.js";
import { JsonContractRepository } from "./modules/contracts/json-contract.repository.js";
import { VisitGenerationService } from "./modules/contracts/visit-generation.service.js";
import { VisitRealignmentService } from "./modules/contracts/visit-realignment.service.js";
import { CustomerImportController } from "./modules/customer-import/customer-import.controller.js";
import { CustomerImportService } from "./modules/customer-import/customer-import.service.js";
import { CustomersController } from "./modules/customers/customers.controller.js";
import { CustomersService } from "./modules/customers/customers.service.js";
import { JsonCustomerRepository } from "./modules/customers/json-customer.repository.js";
import { ImportJournalService } from "./modules/import-runs/import-journal.service.js";
import { ImportRunsController } from "./modules/import-runs/import-runs.controller.js";
import { JsonImportRunRepository } from "./modules/import-runs/json-import-run.repository.js";
import { IgnGeocoder } from "./modules/locations/ign-geocoder.js";
import { JsonPlacementRepository } from "./modules/locations/json-placement.repository.js";
import { LocationsController } from "./modules/locations/locations.controller.js";
import { LocationsService } from "./modules/locations/locations.service.js";
import { ParcImportController } from "./modules/parc-import/parc-import.controller.js";
import { ParcImportService } from "./modules/parc-import/parc-import.service.js";
import { PlanningController } from "./modules/planning/planning.controller.js";
import { PlanningService } from "./modules/planning/planning.service.js";
import { SearchController } from "./modules/search/search.controller.js";
import { SearchService } from "./modules/search/search.service.js";
import { JsonSectorRepository } from "./modules/sectors/json-sector.repository.js";
import { SectorsController } from "./modules/sectors/sectors.controller.js";
import { SectorsService } from "./modules/sectors/sectors.service.js";
import { JsonSiteRepository } from "./modules/sites/json-site.repository.js";
import { SitesController } from "./modules/sites/sites.controller.js";
import { SitesService } from "./modules/sites/sites.service.js";
import { TeamImportController } from "./modules/team-import/team-import.controller.js";
import { TeamImportService } from "./modules/team-import/team-import.service.js";
import { JsonUnitRepository } from "./modules/units/json-unit.repository.js";
import { UnitsController } from "./modules/units/units.controller.js";
import { UnitsService } from "./modules/units/units.service.js";
import { JsonUserRepository } from "./modules/users/json-user.repository.js";
import { UsersController } from "./modules/users/users.controller.js";
import { UsersService } from "./modules/users/users.service.js";
import { JsonWorkOrderRepository } from "./modules/work-orders/json-work-order.repository.js";
import { WorkOrdersController } from "./modules/work-orders/work-orders.controller.js";
import { WorkOrdersService } from "./modules/work-orders/work-orders.service.js";
import { JsonCollectionStore } from "./storage/json-collection-store.js";

/**
 * Câblage de l'application.
 *
 * C'est le seul endroit qui sait que le stockage est en JSON : les services ne
 * connaissent que les jetons de port. Le jour de la migration SQLite, seules
 * les trois lignes de `useFactory` changent (ADR-001).
 */
@Module({})
export class AppModule {}

/** Construit le module racine à partir d'une configuration validée. */
export function createAppModule(config: ApiConfig): DynamicModule {
  return {
    module: AppModule,
    imports: [
      JwtModule.register({
        secret: config.JWT_SECRET,
        signOptions: { expiresIn: config.JWT_EXPIRES_IN },
      }),
    ],
    controllers: [
      AuthController,
      ComplianceController,
      ContactsController,
      ContractImportController,
      ContractsController,
      CustomerImportController,
      CustomersController,
      HealthController,
      ImportRunsController,
      LocationsController,
      ParcImportController,
      PlanningController,
      SearchController,
      SectorsController,
      SitesController,
      TeamImportController,
      UnitsController,
      UsersController,
      WorkOrdersController,
    ],
    providers: [
      { provide: API_CONFIG, useValue: config },
      {
        provide: JsonCollectionStore,
        useFactory: () => new JsonCollectionStore(config.DATA_DIR),
      },
      {
        provide: CONTACT_REPOSITORY,
        useFactory: (store: JsonCollectionStore) => new JsonContactRepository(store),
        inject: [JsonCollectionStore],
      },
      {
        provide: CONTRACT_REPOSITORY,
        useFactory: (store: JsonCollectionStore) => new JsonContractRepository(store),
        inject: [JsonCollectionStore],
      },
      {
        provide: CUSTOMER_REPOSITORY,
        useFactory: (store: JsonCollectionStore) => new JsonCustomerRepository(store),
        inject: [JsonCollectionStore],
      },
      {
        provide: IMPORT_RUN_REPOSITORY,
        useFactory: (store: JsonCollectionStore) => new JsonImportRunRepository(store),
        inject: [JsonCollectionStore],
      },
      {
        provide: GEOCODER,
        useFactory: () =>
          config.GEOCODER_URL === null ? null : new IgnGeocoder(config.GEOCODER_URL),
      },
      {
        provide: PLACEMENT_REPOSITORY,
        useFactory: (store: JsonCollectionStore) => new JsonPlacementRepository(store),
        inject: [JsonCollectionStore],
      },
      {
        provide: SECTOR_REPOSITORY,
        useFactory: (store: JsonCollectionStore) => new JsonSectorRepository(store),
        inject: [JsonCollectionStore],
      },
      {
        provide: SITE_REPOSITORY,
        useFactory: (store: JsonCollectionStore) => new JsonSiteRepository(store),
        inject: [JsonCollectionStore],
      },
      {
        provide: UNIT_REPOSITORY,
        useFactory: (store: JsonCollectionStore) => new JsonUnitRepository(store),
        inject: [JsonCollectionStore],
      },
      {
        provide: USER_REPOSITORY,
        useFactory: (store: JsonCollectionStore) => new JsonUserRepository(store),
        inject: [JsonCollectionStore],
      },
      {
        provide: WORK_ORDER_REPOSITORY,
        useFactory: (store: JsonCollectionStore) => new JsonWorkOrderRepository(store),
        inject: [JsonCollectionStore],
      },
      AuthService,
      ComplianceService,
      ContactsService,
      ContractImportService,
      ContractsService,
      CustomerImportService,
      CustomersService,
      ImportJournalService,
      LocationsService,
      ParcImportService,
      PlanningService,
      SearchService,
      SectorsService,
      SitesService,
      TeamImportService,
      UnitsService,
      UsersService,
      VisitGenerationService,
      VisitRealignmentService,
      WorkOrdersService,
      { provide: APP_GUARD, useClass: JwtAuthGuard },
      { provide: APP_FILTER, useClass: DomainExceptionFilter },
    ],
  };
}
