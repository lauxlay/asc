import type {
  ImportCancellationResponse,
  ImportRunListResponse,
  ImportRunResponse,
} from "@asc/contracts";
import { Controller, Get, HttpCode, HttpStatus, Inject, Param, Post } from "@nestjs/common";
import type { JwtPayload } from "../../auth/auth.service.js";
import { CurrentUser } from "../../auth/current-user.decorator.js";
import { ImportJournalService } from "./import-journal.service.js";

/** Journal des imports (spec 017). Le `tenantId` vient du jeton. */
@Controller("import-runs")
export class ImportRunsController {
  constructor(@Inject(ImportJournalService) private readonly journal: ImportJournalService) {}

  @Get()
  async list(@CurrentUser() user: JwtPayload): Promise<ImportRunListResponse> {
    return { items: [...(await this.journal.list(user.tenantId))] };
  }

  @Get(":id/cancellation")
  async previewCancellation(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
  ): Promise<ImportCancellationResponse> {
    return this.journal.previewCancellation(user.tenantId, id);
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  async cancel(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
  ): Promise<ImportRunResponse> {
    return this.journal.cancel(user.tenantId, user.sub, id);
  }
}
