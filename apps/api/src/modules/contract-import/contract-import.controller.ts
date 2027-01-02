import {
  type AnalyzeContractImportRequest,
  type AnalyzeContractImportResponse,
  analyzeContractImportRequestSchema,
  type CommitContractImportRequest,
  type CommitContractImportResponse,
  commitContractImportRequestSchema,
} from "@asc/contracts";
import { Body, Controller, HttpCode, HttpStatus, Inject, Post } from "@nestjs/common";
import type { JwtPayload } from "../../auth/auth.service.js";
import { CurrentUser } from "../../auth/current-user.decorator.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import { ContractImportService } from "./contract-import.service.js";

/**
 * Import des contrats, en deux temps (spec 016).
 *
 * Le `tenantId` vient du jeton (`@CurrentUser`), jamais du corps.
 */
@Controller("contract-import")
export class ContractImportController {
  constructor(
    @Inject(ContractImportService) private readonly contractImport: ContractImportService,
  ) {}

  @Post("analyze")
  @HttpCode(HttpStatus.OK)
  async analyze(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(analyzeContractImportRequestSchema))
    body: AnalyzeContractImportRequest,
  ): Promise<AnalyzeContractImportResponse> {
    return this.contractImport.analyze(user.tenantId, body);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async commit(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(commitContractImportRequestSchema))
    body: CommitContractImportRequest,
  ): Promise<CommitContractImportResponse> {
    return this.contractImport.commit(user.tenantId, user.sub, body);
  }
}
