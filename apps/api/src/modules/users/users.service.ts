import { randomUUID } from "node:crypto";
import type { CreateUserRequest, OpenAccountRequest, UpdateUserRequest } from "@asc/contracts";
import type { Id, TeamMember } from "@asc/domain";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { hashPassword } from "../../auth/password.js";
import { SECTOR_REPOSITORY, USER_REPOSITORY } from "../../common/tokens.js";
import type { SectorRepository } from "../sectors/sector.repository.js";
import {
  BLANK_PROFILE,
  type PersistedUser,
  toTeamMember,
  type UserRepository,
} from "./user.repository.js";

/**
 * Comptes (spec 008, R1) et fiches d'équipe (spec 020, R1 et R2).
 *
 * Aucune méthode ne rend `passwordHash` : le service traduit systématiquement
 * l'enregistrement stocké en entité de domaine, qui ne porte pas le secret.
 * C'est la seule barrière nécessaire pour que le hachage ne fuie jamais dans
 * une réponse.
 *
 * **Pas de contrôle de rôle** : il n'en existe nulle part dans le produit et
 * aucun lot ne le porte (registre des décisions métier, A2). En ajouter un ici
 * seulement donnerait l'illusion d'un contrôle d'accès.
 */
@Injectable()
export class UsersService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(SECTOR_REPOSITORY) private readonly sectors: SectorRepository,
  ) {}

  /** Actifs et désactivés : un compte fermé doit rester visible pour être rouvert. */
  async list(tenantId: Id): Promise<readonly TeamMember[]> {
    return (await this.users.findAll(tenantId)).map(toTeamMember);
  }

  async getById(tenantId: Id, id: Id): Promise<TeamMember> {
    return toTeamMember(await this.#require(tenantId, id));
  }

  /**
   * Crée un utilisateur actif.
   *
   * Le mot de passe initial est choisi par l'administrateur et transmis hors de
   * l'outil (R1.4) : la Phase 0 n'a pas de service d'e-mail, donc ni invitation
   * ni lien de réinitialisation.
   */
  async create(tenantId: Id, input: CreateUserRequest): Promise<TeamMember> {
    const user = {
      ...BLANK_PROFILE,
      id: randomUUID(),
      tenantId,
      email: input.email,
      name: input.name,
      role: input.role,
      active: true,
      isFieldWorker: input.isFieldWorker ?? input.role === "technician",
      passwordHash: await hashPassword(input.password),
    } satisfies PersistedUser;

    // L'unicité de l'email est tranchée par l'adaptateur, pas ici (R1.7) : un
    // « je vérifie puis j'écris » depuis le service laisserait deux créations
    // simultanées passer toutes les deux.
    const created = await this.users.createIfEmailFree(user);
    if (created === null) {
      throw new ConflictException(`L'email ${input.email} est déjà utilisé`);
    }
    return toTeamMember(created);
  }

  /**
   * Désactive, réactive, corrige un nom, tient la fiche d'équipe.
   *
   * `currentUserId` sert à une seule règle : **on ne peut pas se désactiver
   * soi-même** (R1.8). C'est la seule façon de se verrouiller dehors sans
   * recours en Phase 0, où personne ne peut rouvrir un compte de l'extérieur.
   */
  async update(
    tenantId: Id,
    id: Id,
    changes: UpdateUserRequest,
    currentUserId: Id,
  ): Promise<TeamMember> {
    const current = await this.#require(tenantId, id);

    if (changes.active === false && id === currentUserId) {
      throw new UnprocessableEntityException(
        "Vous ne pouvez pas désactiver votre propre compte : personne ne pourrait le rouvrir",
      );
    }

    if (changes.sectorIds !== undefined) {
      await this.#assertSectorsExist(tenantId, changes.sectorIds);
    }

    const updated: PersistedUser = {
      ...current,
      ...(changes.name === undefined ? {} : { name: changes.name }),
      ...(changes.active === undefined ? {} : { active: changes.active }),
      ...(changes.isFieldWorker === undefined ? {} : { isFieldWorker: changes.isFieldWorker }),
      ...(changes.phone === undefined ? {} : { phone: changes.phone }),
      ...(changes.startingPoint === undefined ? {} : { startingPoint: changes.startingPoint }),
      // Triées et sans doublon : l'ordre des clics n'est pas un changement pour
      // un réimport.
      ...(changes.sectorIds === undefined
        ? {}
        : { sectorIds: [...new Set(changes.sectorIds)].sort() }),
      ...(changes.workingDays === undefined
        ? {}
        : { workingDays: [...new Set(changes.workingDays)].sort() }),
      ...(changes.qualifications === undefined
        ? {}
        : {
            qualifications: changes.qualifications.toSorted((left, right) =>
              left.name.localeCompare(right.name),
            ),
          }),
    };
    await this.users.save(updated);
    return toTeamMember(updated);
  }

  /** Ouvre le compte d'une personne reprise d'un fichier (spec 020, R2.2). */
  async openAccount(
    tenantId: Id,
    id: Id,
    { email, password }: OpenAccountRequest,
  ): Promise<TeamMember> {
    const current = await this.#require(tenantId, id);
    if (current.passwordHash !== null) {
      throw new ConflictException(`${current.name} a déjà un compte`);
    }
    const opened = await this.users.openAccount(tenantId, id, {
      email,
      passwordHash: await hashPassword(password),
    });
    if (opened === null) {
      throw new ConflictException(`L'email ${email} est déjà utilisé`);
    }
    return toTeamMember(opened);
  }

  /** Un secteur d'un autre tenant est traité comme inconnu (ADR-001). */
  async #assertSectorsExist(tenantId: Id, sectorIds: readonly Id[]): Promise<void> {
    const known = new Set((await this.sectors.findAll(tenantId)).map((sector) => sector.id));
    const unknown = sectorIds.find((id) => !known.has(id));
    if (unknown !== undefined) {
      throw new BadRequestException(`Secteur ${unknown} introuvable`);
    }
  }

  async #require(tenantId: Id, id: Id): Promise<PersistedUser> {
    const user = await this.users.findById(tenantId, id);
    if (user === null) {
      throw new NotFoundException(`Utilisateur ${id} introuvable`);
    }
    return user;
  }
}
