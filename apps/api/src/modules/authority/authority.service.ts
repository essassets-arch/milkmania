import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthorityPanel as PrismaAuthorityPanel, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import {
  AUTHORITY_PANELS,
  AUTHORITY_PANEL_META,
  AUTHORITY_SECTIONS_BY_KEY,
  authorityPanelToRole,
  getPlainErrorMessage,
  getSectionAccessSummary,
  getSectionsForPanel,
  grantsEqual,
  isSectionRestricted,
  normalizeAuthorityGrant,
  roleToAuthorityPanel,
  type AuthorityGrant,
  type AuthorityPanel,
  type AuthoritySectionDefinition,
  type AuthoritySectionKey,
  type EffectiveAuthorityMap,
} from '@milkmania/shared';
import { ARGON2_OPTIONS } from '../../common/constants/auth.constants';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { normalizePhone } from '../../common/utils/phone.util';
import { AuditService } from '../audit/audit.service';
import type {
  CreateFinanceUserDto,
  ListPanelAuthorityQueryDto,
  SectionAuthorityUpdateItemDto,
  UpdateFinanceUserDto,
} from './dto/authority.dto';

const CACHE_TTL_SECONDS = 60;
const PANEL_VER_PREFIX = 'authz:pver:v1:';
const EFF_CACHE_PREFIX = 'authz:eff:v1:';

function toGrant(row: {
  canRead: boolean;
  canWrite: boolean;
  canEdit: boolean;
  canDelete: boolean;
}): AuthorityGrant {
  return {
    read: row.canRead,
    write: row.canWrite,
    edit: row.canEdit,
    delete: row.canDelete,
  };
}

@Injectable()
export class AuthorityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  private async getPanelVersion(panel: AuthorityPanel): Promise<string> {
    try {
      const v = await this.redis.client.get(`${PANEL_VER_PREFIX}${panel}`);
      return v ?? '0';
    } catch {
      return '0';
    }
  }

  async invalidatePanelCache(panel: AuthorityPanel): Promise<void> {
    try {
      await this.redis.client.incr(`${PANEL_VER_PREFIX}${panel}`);
    } catch {
      // Cache invalidation failure falls back gracefully to TTL/DB
    }
  }

  async invalidateUserCache(userId: string, panel: AuthorityPanel): Promise<void> {
    try {
      const pver = await this.getPanelVersion(panel);
      await this.redis.client.del(`${EFF_CACHE_PREFIX}${panel}:${pver}:${userId}`);
    } catch {
      // Cache invalidation failure falls back gracefully to TTL/DB
    }
  }

  private async getPanelDefaultMap(
    panel: AuthorityPanel,
  ): Promise<Record<string, AuthorityGrant>> {
    const rows = await this.prisma.panelAuthorityPolicy.findMany({
      where: { panel: panel as PrismaAuthorityPanel },
      select: {
        sectionKey: true,
        canRead: true,
        canWrite: true,
        canEdit: true,
        canDelete: true,
      },
    });
    const byKey = new Map(rows.map((r) => [r.sectionKey, toGrant(r)]));
    const result: Record<string, AuthorityGrant> = {};

    for (const def of getSectionsForPanel(panel)) {
      const stored = byKey.get(def.key);
      result[def.key] = normalizeAuthorityGrant(
        stored ?? def.defaultGrant,
        def.supported,
      );
    }
    return result;
  }

  private computeBaselineForSection(
    def: AuthoritySectionDefinition,
    panelDefault: AuthorityGrant,
    staffPermissionsSet: Set<string> | null,
  ): AuthorityGrant {
    if (def.panel === 'ADMIN_STAFF' && staffPermissionsSet !== null) {
      if (
        def.legacyStaffPermission &&
        !staffPermissionsSet.has(def.legacyStaffPermission)
      ) {
        return { read: false, write: false, edit: false, delete: false };
      }
    }
    return normalizeAuthorityGrant(panelDefault, def.supported);
  }

  async resolveEffectiveAuthorityForUser(
    userId: string,
    role: UserRole,
    staffRolePermissions?: string[] | null,
  ): Promise<EffectiveAuthorityMap | null> {
    if (role === UserRole.SUPER_ADMIN) {
      return null;
    }
    const panel = roleToAuthorityPanel(role);
    if (!panel) {
      return null;
    }

    const pver = await this.getPanelVersion(panel);
    const cacheKey = `${EFF_CACHE_PREFIX}${panel}:${pver}:${userId}`;

    try {
      const cached = await this.redis.client.get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as EffectiveAuthorityMap;
      }
    } catch {
      // Fall through to authoritative PostgreSQL read
    }

    const [panelDefaults, overrides, staffPermList] = await Promise.all([
      this.getPanelDefaultMap(panel),
      this.prisma.userAuthorityOverride.findMany({
        where: { userId, panel: panel as PrismaAuthorityPanel },
        select: {
          sectionKey: true,
          canRead: true,
          canWrite: true,
          canEdit: true,
          canDelete: true,
        },
      }),
      panel === 'ADMIN_STAFF'
        ? staffRolePermissions !== undefined
          ? Promise.resolve(staffRolePermissions ?? [])
          : this.prisma.user
              .findUnique({
                where: { id: userId },
                select: { staffRole: { select: { isActive: true, permissions: true } } },
              })
              .then((u) =>
                u?.staffRole?.isActive ? (u.staffRole.permissions ?? []) : [],
              )
        : Promise.resolve<string[] | null>(null),
    ]);

    const overrideMap = new Map(overrides.map((o) => [o.sectionKey, toGrant(o)]));
    const staffSet =
      panel === 'ADMIN_STAFF' ? new Set(staffPermList ?? []) : null;

    const effective: EffectiveAuthorityMap = {};
    for (const def of getSectionsForPanel(panel)) {
      const override = overrideMap.get(def.key);
      if (override) {
        effective[def.key] = normalizeAuthorityGrant(override, def.supported);
      } else {
        const panelDef = panelDefaults[def.key] ?? def.defaultGrant;
        effective[def.key] = this.computeBaselineForSection(
          def,
          panelDef,
          staffSet,
        );
      }
    }

    try {
      await this.redis.client.set(
        cacheKey,
        JSON.stringify(effective),
        'EX',
        CACHE_TTL_SECONDS,
      );
    } catch {
      // Non-fatal cache write failure
    }

    return effective;
  }

  private assertPanelValid(panel: string): AuthorityPanel {
    if (!(AUTHORITY_PANELS as readonly string[]).includes(panel)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Selected panel is not valid.',
        userMessage: 'Selected panel is not valid.',
      });
    }
    return panel as AuthorityPanel;
  }

  async getOverview() {
    const [
      roleCounts,
      panelPolicies,
      overrideGroups,
      restrictedUserOverrides,
    ] = await Promise.all([
      this.prisma.user.groupBy({
        by: ['role'],
        where: {
          deletedAt: null,
          role: {
            in: [
              UserRole.FINANCE,
              UserRole.VENDOR,
              UserRole.DELIVERY_BOY,
              UserRole.STAFF,
            ],
          },
        },
        _count: { id: true },
      }),
      this.prisma.panelAuthorityPolicy.findMany({
        select: {
          panel: true,
          sectionKey: true,
          canRead: true,
          canWrite: true,
          canEdit: true,
          canDelete: true,
        },
      }),
      this.prisma.userAuthorityOverride.groupBy({
        by: ['panel', 'userId'],
        where: { user: { deletedAt: null } },
        _count: { id: true },
      }),
      this.prisma.userAuthorityOverride.findMany({
        where: { user: { deletedAt: null } },
        select: {
          panel: true,
          sectionKey: true,
          canRead: true,
          canWrite: true,
          canEdit: true,
          canDelete: true,
        },
      }),
    ]);

    const roleCountMap = new Map(roleCounts.map((r) => [r.role, r._count.id]));
    const policyMap = new Map(
      panelPolicies.map((p) => [`${p.panel}:${p.sectionKey}`, toGrant(p)]),
    );

    let totalPeopleCount = 0;
    let totalRestrictedPanelSections = 0;

    const panels = AUTHORITY_PANELS.map((panelKey) => {
      const meta = AUTHORITY_PANEL_META[panelKey];
      const peopleCount = roleCountMap.get(meta.role as UserRole) ?? 0;
      totalPeopleCount += peopleCount;

      const sections = getSectionsForPanel(panelKey);
      let restrictedDefaultCount = 0;
      for (const sec of sections) {
        const grant =
          policyMap.get(`${panelKey}:${sec.key}`) ?? sec.defaultGrant;
        if (isSectionRestricted(grant, sec.supported)) {
          restrictedDefaultCount += 1;
        }
      }
      totalRestrictedPanelSections += restrictedDefaultCount;

      const customPeopleCount = overrideGroups.filter(
        (g) => g.panel === panelKey,
      ).length;

      return {
        panel: panelKey,
        label: meta.label,
        shortLabel: meta.shortLabel,
        description: meta.description,
        portalPath: meta.portalPath,
        managePeopleHref: meta.managePeopleHref ?? null,
        managePeopleLabel: meta.managePeopleLabel ?? null,
        sectionCount: sections.length,
        peopleCount,
        customPeopleCount,
        restrictedDefaultCount,
      };
    });

    const restrictedOverrideEntries = restrictedUserOverrides.filter((o) => {
      const def = AUTHORITY_SECTIONS_BY_KEY[o.sectionKey as AuthoritySectionKey];
      return def ? isSectionRestricted(toGrant(o), def.supported) : false;
    }).length;

    return {
      summary: {
        panelsCount: AUTHORITY_PANELS.length,
        activePeopleCount: totalPeopleCount,
        customOverrideUsersCount: new Set(overrideGroups.map((g) => g.userId)).size,
        restrictedSectionsCount:
          totalRestrictedPanelSections + restrictedOverrideEntries,
      },
      panels,
    };
  }

  async getPanelMatrix(panelRaw: string, query: ListPanelAuthorityQueryDto) {
    const panel = this.assertPanelValid(panelRaw);
    const meta = AUTHORITY_PANEL_META[panel];
    const targetRole = authorityPanelToRole(panel) as UserRole;
    const sections = getSectionsForPanel(panel);
    const panelDefaults = await this.getPanelDefaultMap(panel);

    const search = query.search?.trim() || '';
    const filter = query.filter ?? 'all';
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;

    const users = await this.prisma.user.findMany({
      where: {
        role: targetRole,
        deletedAt: null,
        ...(search
          ? {
              OR: [
                { fullName: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                ...(panel === 'VENDOR'
                  ? [
                      {
                        vendorProfile: {
                          companyName: { contains: search, mode: 'insensitive' as const },
                        },
                      },
                    ]
                  : []),
                ...(panel === 'DELIVERY'
                  ? [
                      {
                        deliveryBoyProfile: {
                          employeeCode: { contains: search, mode: 'insensitive' as const },
                        },
                      },
                    ]
                  : []),
              ],
            }
          : {}),
      },
      orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
      select: {
        id: true,
        role: true,
        fullName: true,
        phone: true,
        email: true,
        isActive: true,
        lastLoginAt: true,
        vendorProfile: {
          select: { id: true, companyName: true, isActive: true },
        },
        deliveryBoyProfile: {
          select: { id: true, employeeCode: true, vehicleNumber: true, isActive: true },
        },
        staffRole: {
          select: { id: true, name: true, isActive: true, permissions: true },
        },
        authorityOverrides: {
          where: { panel: panel as PrismaAuthorityPanel },
          select: {
            sectionKey: true,
            canRead: true,
            canWrite: true,
            canEdit: true,
            canDelete: true,
          },
        },
      },
    });

    const mappedPeople = users.map((u) => {
      const overrideMap = new Map(
        u.authorityOverrides.map((o) => [o.sectionKey, toGrant(o)]),
      );
      const staffSet =
        panel === 'ADMIN_STAFF'
          ? new Set(u.staffRole?.isActive ? (u.staffRole.permissions ?? []) : [])
          : null;

      let restrictedCount = 0;
      let hiddenCount = 0;
      for (const sec of sections) {
        const override = overrideMap.get(sec.key);
        const eff = override
          ? normalizeAuthorityGrant(override, sec.supported)
          : this.computeBaselineForSection(
              sec,
              panelDefaults[sec.key] ?? sec.defaultGrant,
              staffSet,
            );
        if (!eff.read) hiddenCount += 1;
        if (isSectionRestricted(eff, sec.supported)) restrictedCount += 1;
      }

      const subtitle =
        panel === 'VENDOR'
          ? u.vendorProfile?.companyName || u.phone
          : panel === 'DELIVERY'
            ? [u.deliveryBoyProfile?.employeeCode, u.phone]
                .filter(Boolean)
                .join(' · ')
            : panel === 'ADMIN_STAFF'
              ? [u.staffRole?.name ?? 'No Role', u.phone].filter(Boolean).join(' · ')
              : [u.email, u.phone].filter(Boolean).join(' · ');

      return {
        userId: u.id,
        fullName: u.fullName,
        phone: u.phone,
        email: u.email,
        subtitle,
        isActive: u.isActive,
        lastLoginAt: u.lastLoginAt,
        staffRoleName: u.staffRole?.name ?? null,
        hasCustomOverrides: u.authorityOverrides.length > 0,
        overrideCount: u.authorityOverrides.length,
        restrictedCount,
        hiddenCount,
      };
    });

    const filteredPeople = mappedPeople.filter((p) => {
      if (filter === 'custom') return p.hasCustomOverrides;
      if (filter === 'default') return !p.hasCustomOverrides;
      if (filter === 'restricted') return p.restrictedCount > 0;
      return true;
    });

    const total = filteredPeople.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const start = (page - 1) * limit;
    const pagedPeople = filteredPeople.slice(start, start + limit);

    const sectionRows = sections.map((sec) => {
      const grant = panelDefaults[sec.key] ?? sec.defaultGrant;
      return {
        key: sec.key,
        label: sec.label,
        description: sec.description,
        group: sec.group,
        routes: sec.routes,
        supported: sec.supported,
        actionHints: sec.actionHints ?? {},
        grant,
        isRestricted: isSectionRestricted(grant, sec.supported),
        summary: getSectionAccessSummary(grant, sec.supported),
      };
    });

    return {
      panel: {
        key: panel,
        label: meta.label,
        shortLabel: meta.shortLabel,
        description: meta.description,
        portalPath: meta.portalPath,
        managePeopleHref: meta.managePeopleHref ?? null,
        managePeopleLabel: meta.managePeopleLabel ?? null,
      },
      sections: sectionRows,
      people: pagedPeople,
      peopleCounts: {
        all: mappedPeople.length,
        custom: mappedPeople.filter((p) => p.hasCustomOverrides).length,
        default: mappedPeople.filter((p) => !p.hasCustomOverrides).length,
        restricted: mappedPeople.filter((p) => p.restrictedCount > 0).length,
      },
      meta: { page, limit, total, totalPages },
    };
  }

  async getPersonAuthority(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        role: true,
        fullName: true,
        phone: true,
        email: true,
        isActive: true,
        lastLoginAt: true,
        vendorProfile: { select: { id: true, companyName: true } },
        deliveryBoyProfile: { select: { id: true, employeeCode: true } },
        staffRole: { select: { id: true, name: true, isActive: true, permissions: true } },
        authorityOverrides: {
          select: {
            panel: true,
            sectionKey: true,
            canRead: true,
            canWrite: true,
            canEdit: true,
            canDelete: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    if (user.role === UserRole.SUPER_ADMIN) {
      throw new BadRequestException({
        code: 'CANNOT_RESTRICT_SUPER_ADMIN',
        message: getPlainErrorMessage('CANNOT_RESTRICT_SUPER_ADMIN'),
        userMessage: getPlainErrorMessage('CANNOT_RESTRICT_SUPER_ADMIN'),
      });
    }

    const panel = roleToAuthorityPanel(user.role);
    if (!panel) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'This account type is not managed in Panel Authority.',
        userMessage: 'This account type is not managed in Panel Authority.',
      });
    }

    const sections = getSectionsForPanel(panel);
    const panelDefaults = await this.getPanelDefaultMap(panel);
    const overrideMap = new Map(
      user.authorityOverrides
        .filter((o) => o.panel === panel)
        .map((o) => [o.sectionKey, toGrant(o)]),
    );
    const staffSet =
      panel === 'ADMIN_STAFF'
        ? new Set(user.staffRole?.isActive ? (user.staffRole.permissions ?? []) : [])
        : null;

    const rows = sections.map((sec) => {
      const panelDefaultGrant = panelDefaults[sec.key] ?? sec.defaultGrant;
      const baselineGrant = this.computeBaselineForSection(
        sec,
        panelDefaultGrant,
        staffSet,
      );
      const override = overrideMap.get(sec.key);
      const grant = override
        ? normalizeAuthorityGrant(override, sec.supported)
        : baselineGrant;

      return {
        key: sec.key,
        label: sec.label,
        description: sec.description,
        group: sec.group,
        routes: sec.routes,
        supported: sec.supported,
        actionHints: sec.actionHints ?? {},
        grant,
        baselineGrant,
        hasOverride: Boolean(override),
        isRestricted: isSectionRestricted(grant, sec.supported),
        summary: getSectionAccessSummary(grant, sec.supported),
      };
    });

    return {
      user: {
        userId: user.id,
        role: user.role,
        panel,
        fullName: user.fullName,
        phone: user.phone,
        email: user.email,
        isActive: user.isActive,
        lastLoginAt: user.lastLoginAt,
        companyName: user.vendorProfile?.companyName ?? null,
        employeeCode: user.deliveryBoyProfile?.employeeCode ?? null,
        staffRoleName: user.staffRole?.name ?? null,
        hasCustomOverrides: overrideMap.size > 0,
        overrideCount: overrideMap.size,
      },
      sections: rows,
    };
  }

  async updatePanelPolicy(
    panelRaw: string,
    updates: SectionAuthorityUpdateItemDto[],
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const panel = this.assertPanelValid(panelRaw);
    const currentDefaults = await this.getPanelDefaultMap(panel);

    const validatedUpdates = updates.map((item) => {
      const def = AUTHORITY_SECTIONS_BY_KEY[item.sectionKey];
      if (!def || def.panel !== panel) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: `Section "${item.sectionKey}" does not belong to this panel.`,
          userMessage: 'One of the selected sections does not belong to this panel.',
        });
      }
      const before = currentDefaults[def.key] ?? def.defaultGrant;
      const after = normalizeAuthorityGrant(
        {
          read: item.read,
          write: item.write,
          edit: item.edit,
          delete: item.delete,
        },
        def.supported,
        before,
      );
      return { def, before, after };
    });

    await this.prisma.runInTransaction(async (tx) => {
      const beforeAudit: Record<string, AuthorityGrant> = {};
      const afterAudit: Record<string, AuthorityGrant> = {};

      for (const { def, before, after } of validatedUpdates) {
        beforeAudit[def.key] = before;
        afterAudit[def.key] = after;

        await tx.panelAuthorityPolicy.upsert({
          where: {
            panel_sectionKey: {
              panel: panel as PrismaAuthorityPanel,
              sectionKey: def.key,
            },
          },
          update: {
            canRead: after.read,
            canWrite: after.write,
            canEdit: after.edit,
            canDelete: after.delete,
            updatedByUserId: actor.userId,
          },
          create: {
            panel: panel as PrismaAuthorityPanel,
            sectionKey: def.key,
            canRead: after.read,
            canWrite: after.write,
            canEdit: after.edit,
            canDelete: after.delete,
            updatedByUserId: actor.userId,
          },
        });
      }

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'AUTHORITY_PANEL_POLICY_UPDATED',
          entityType: 'Authority',
          entityId: panel,
          before: beforeAudit,
          after: afterAudit,
          metadata: { panel, updatedSections: validatedUpdates.length },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    await this.invalidatePanelCache(panel);

    const freshDefaults = await this.getPanelDefaultMap(panel);
    const freshSections = getSectionsForPanel(panel).map((sec) => {
      const grant = freshDefaults[sec.key] ?? sec.defaultGrant;
      return {
        key: sec.key,
        label: sec.label,
        description: sec.description,
        group: sec.group,
        routes: sec.routes,
        supported: sec.supported,
        actionHints: sec.actionHints ?? {},
        grant,
        isRestricted: isSectionRestricted(grant, sec.supported),
        summary: getSectionAccessSummary(grant, sec.supported),
      };
    });

    return {
      panel,
      updated: validatedUpdates.map((u) => ({
        sectionKey: u.def.key,
        grant: u.after,
        summary: getSectionAccessSummary(u.after, u.def.supported),
      })),
      sections: freshSections,
    };
  }

  async updatePersonAuthority(
    userId: string,
    updates: SectionAuthorityUpdateItemDto[],
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const person = await this.getPersonAuthority(userId);
    const panel = person.user.panel;
    const currentByKey = new Map(person.sections.map((s) => [s.key, s]));

    const validatedUpdates = updates.map((item) => {
      const def = AUTHORITY_SECTIONS_BY_KEY[item.sectionKey];
      if (!def || def.panel !== panel) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: `Section "${item.sectionKey}" does not belong to this person's panel.`,
          userMessage: 'One of the selected sections does not match this person’s panel.',
        });
      }
      const existingSection = currentByKey.get(def.key)!;
      const before = existingSection.grant;
      const after = normalizeAuthorityGrant(
        {
          read: item.read,
          write: item.write,
          edit: item.edit,
          delete: item.delete,
        },
        def.supported,
        before,
      );
      return { def, before, after, baselineGrant: existingSection.baselineGrant };
    });

    await this.prisma.runInTransaction(async (tx) => {
      const beforeAudit: Record<string, AuthorityGrant> = {};
      const afterAudit: Record<string, AuthorityGrant> = {};

      for (const { def, before, after, baselineGrant } of validatedUpdates) {
        beforeAudit[def.key] = before;
        afterAudit[def.key] = after;

        // If the updated grant exactly matches the baseline and the user only toggled
        // back to default, keep explicit override clean or remove if matching panel default.
        if (grantsEqual(after, baselineGrant)) {
          await tx.userAuthorityOverride.deleteMany({
            where: {
              userId,
              panel: panel as PrismaAuthorityPanel,
              sectionKey: def.key,
            },
          });
        } else {
          await tx.userAuthorityOverride.upsert({
            where: {
              userId_panel_sectionKey: {
                userId,
                panel: panel as PrismaAuthorityPanel,
                sectionKey: def.key,
              },
            },
            update: {
              canRead: after.read,
              canWrite: after.write,
              canEdit: after.edit,
              canDelete: after.delete,
              updatedByUserId: actor.userId,
            },
            create: {
              userId,
              panel: panel as PrismaAuthorityPanel,
              sectionKey: def.key,
              canRead: after.read,
              canWrite: after.write,
              canEdit: after.edit,
              canDelete: after.delete,
              updatedByUserId: actor.userId,
            },
          });
        }
      }

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'AUTHORITY_USER_OVERRIDE_UPDATED',
          entityType: 'Authority',
          entityId: userId,
          before: beforeAudit,
          after: afterAudit,
          metadata: {
            panel,
            targetUserName: person.user.fullName,
            updatedSections: validatedUpdates.length,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    await this.invalidateUserCache(userId, panel);
    return this.getPersonAuthority(userId);
  }

  async resetPersonAuthority(
    userId: string,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const person = await this.getPersonAuthority(userId);
    const panel = person.user.panel;

    await this.prisma.runInTransaction(async (tx) => {
      const deleted = await tx.userAuthorityOverride.deleteMany({
        where: { userId, panel: panel as PrismaAuthorityPanel },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'AUTHORITY_USER_RESET_TO_DEFAULT',
          entityType: 'Authority',
          entityId: userId,
          metadata: {
            panel,
            targetUserName: person.user.fullName,
            clearedOverrides: deleted.count,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    await this.invalidateUserCache(userId, panel);
    return this.getPersonAuthority(userId);
  }

  async createFinanceUser(
    dto: CreateFinanceUserDto,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const phone = normalizePhone(dto.phone);
    if (!/^\+[1-9]\d{9,14}$/.test(phone)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a valid phone number.',
        userMessage: 'Please enter a valid phone number.',
      });
    }
    const email = dto.email?.trim().toLowerCase() || null;

    const clash = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { phone },
          ...(email
            ? [{ email: { equals: email, mode: 'insensitive' as const } }]
            : []),
        ],
      },
      select: { id: true },
    });
    if (clash) {
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: 'That phone number or email is already registered.',
        userMessage: 'That phone number or email is already registered.',
      });
    }

    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);

    return this.prisma.runInTransaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          role: UserRole.FINANCE,
          fullName: dto.fullName.trim(),
          phone,
          email,
          passwordHash,
          isActive: true,
        },
        select: {
          id: true,
          role: true,
          fullName: true,
          phone: true,
          email: true,
          isActive: true,
          createdAt: true,
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'FINANCE_USER_CREATED',
          entityType: 'User',
          entityId: created.id,
          after: { fullName: created.fullName, phone: created.phone, email: created.email },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return created;
    });
  }

  async updateFinanceUser(
    userId: string,
    dto: UpdateFinanceUserDto,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.user.findFirst({
      where: { id: userId, role: UserRole.FINANCE, deletedAt: null },
      select: { id: true, fullName: true, phone: true, email: true, isActive: true },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const nextPhone =
      dto.phone !== undefined ? normalizePhone(dto.phone) : undefined;
    if (nextPhone !== undefined && !/^\+[1-9]\d{9,14}$/.test(nextPhone)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a valid phone number.',
        userMessage: 'Please enter a valid phone number.',
      });
    }
    const nextEmail =
      dto.email !== undefined ? dto.email?.trim().toLowerCase() || null : undefined;

    if (nextPhone || nextEmail) {
      const clash = await this.prisma.user.findFirst({
        where: {
          deletedAt: null,
          id: { not: userId },
          OR: [
            ...(nextPhone ? [{ phone: nextPhone }] : []),
            ...(nextEmail
              ? [{ email: { equals: nextEmail, mode: 'insensitive' as const } }]
              : []),
          ],
        },
        select: { id: true },
      });
      if (clash) {
        throw new ConflictException({
          code: 'RESOURCE_CONFLICT',
          message: 'That phone number or email is already registered.',
          userMessage: 'That phone number or email is already registered.',
        });
      }
    }

    const passwordHash =
      dto.password && dto.password.trim().length >= 8
        ? await argon2.hash(dto.password, ARGON2_OPTIONS)
        : undefined;

    const now = new Date();
    const updated = await this.prisma.runInTransaction(async (tx) => {
      const saved = await tx.user.update({
        where: { id: userId },
        data: {
          ...(dto.fullName ? { fullName: dto.fullName.trim() } : {}),
          ...(nextPhone !== undefined ? { phone: nextPhone } : {}),
          ...(nextEmail !== undefined ? { email: nextEmail } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(passwordHash ? { passwordHash } : {}),
        },
        select: {
          id: true,
          role: true,
          fullName: true,
          phone: true,
          email: true,
          isActive: true,
        },
      });

      if (dto.isActive === false || passwordHash) {
        await tx.userSession.updateMany({
          where: { userId, revokedAt: null },
          data: {
            revokedAt: now,
            revokeReason:
              dto.isActive === false ? 'FINANCE_USER_PAUSED' : 'PASSWORD_RESET',
          },
        });
      }

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'FINANCE_USER_UPDATED',
          entityType: 'User',
          entityId: userId,
          before: { fullName: existing.fullName, isActive: existing.isActive },
          after: {
            fullName: saved.fullName,
            isActive: saved.isActive,
            passwordReset: Boolean(passwordHash),
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return saved;
    });

    await this.invalidateUserCache(userId, 'FINANCE');
    return updated;
  }
}
