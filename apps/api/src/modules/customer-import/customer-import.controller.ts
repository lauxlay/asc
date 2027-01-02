import {
  type AnalyzeCustomerImportRequest,
  type AnalyzeCustomerImportResponse,
  analyzeCustomerImportRequestSchema,
  type CommitCustomerImportRequest,
  type CommitCustomerImportResponse,
  commitCustomerImportRequestSchema,
} from "@asc/contracts";
import { Body, Controller, HttpCode, HttpStatus, Inject, Post } from "@nestjs/common";
import type { JwtPayload } from "../../auth/auth.service.js";
import { CurrentUser } from "../../auth/current-user.decorator.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import { CustomerImportService } from "./customer-import.service.js";

/**
 * Import des clients et contacts, en deux temps (spec 015).
 *
 * Le `tenantId` vient du jeton (`@CurrentUser`), jamais du corps.
 */
@Controller("customer-import")
export class CustomerImportController {
  constructor(
    @Inject(CustomerImportService) private readonly customerImport: CustomerImportService,
  ) {}

  @Post("analyze")
  @HttpCode(HttpStatus.OK)
  async analyze(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(analyzeCustomerImportRequestSchema))
    body: AnalyzeCustomerImportRequest,
  ): Promise<AnalyzeCustomerImportResponse> {
    return this.customerImport.analyze(user.tenantId, body);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async commit(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(commitCustomerImportRequestSchema))
    body: CommitCustomerImportRequest,
  ): Promise<CommitCustomerImportResponse> {
    return this.customerImport.commit(user.tenantId, user.sub, body);
  }
}
