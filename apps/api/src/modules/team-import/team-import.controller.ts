import {
  type AnalyzeTeamImportRequest,
  type AnalyzeTeamImportResponse,
  analyzeTeamImportRequestSchema,
  type CommitTeamImportRequest,
  type CommitTeamImportResponse,
  commitTeamImportRequestSchema,
} from "@asc/contracts";
import { Body, Controller, HttpCode, HttpStatus, Inject, Post } from "@nestjs/common";
import type { JwtPayload } from "../../auth/auth.service.js";
import { CurrentUser } from "../../auth/current-user.decorator.js";
import { ZodValidationPipe } from "../../common/zod-validation.pipe.js";
import { TeamImportService } from "./team-import.service.js";

/**
 * Import de l'équipe, en deux temps (spec 020, R6).
 *
 * Le `tenantId` vient du jeton (`@CurrentUser`), jamais du corps.
 */
@Controller("team-import")
export class TeamImportController {
  constructor(@Inject(TeamImportService) private readonly teamImport: TeamImportService) {}

  @Post("analyze")
  @HttpCode(HttpStatus.OK)
  async analyze(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(analyzeTeamImportRequestSchema))
    body: AnalyzeTeamImportRequest,
  ): Promise<AnalyzeTeamImportResponse> {
    return this.teamImport.analyze(user.tenantId, body);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async commit(
    @CurrentUser() user: JwtPayload,
    @Body(new ZodValidationPipe(commitTeamImportRequestSchema))
    body: CommitTeamImportRequest,
  ): Promise<CommitTeamImportResponse> {
    return this.teamImport.commit(user.tenantId, user.sub, body);
  }
}
