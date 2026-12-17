import { z } from 'zod';

import {
  codeListIdSchema,
  environmentalCodesSchema,
  requiredEnvironmentalCodesSchema,
} from './code.js';
import { nonEmptyString } from './common.js';
import { dbProjectSchema, upsertProjectSchema } from './project/base.js';
import { projectObjectUserRoleSchema } from './projectObject/base.js';
import { dbInvestmentProjectObjectSchema } from './projectObject/investment.js';

export const projectObjectYears = z.object({ year: z.number() });

export const workTableRowSchema = z.object({
  id: nonEmptyString,
  objectName: dbInvestmentProjectObjectSchema.shape.objectName,
  lifecycleState: dbInvestmentProjectObjectSchema.shape.lifecycleState,
  objectStage: dbInvestmentProjectObjectSchema.shape.objectStage,
  objectDateRange: z.object({
    startDate: dbInvestmentProjectObjectSchema.shape.startDate,
    endDate: dbInvestmentProjectObjectSchema.shape.endDate,
  }),
  projectDateRange: z.object({
    startDate: dbProjectSchema.shape.startDate,
    endDate: dbProjectSchema.shape.endDate,
  }),
  projectLink: z.object({
    projectId: dbInvestmentProjectObjectSchema.shape.projectId,
    projectName: upsertProjectSchema.shape.projectName,
    projectIndex: z.number(),
  }),
  objectType: dbInvestmentProjectObjectSchema.shape.objectType,
  objectCategory: dbInvestmentProjectObjectSchema.shape.objectCategory,
  objectUsage: dbInvestmentProjectObjectSchema.shape.objectUsage,
  operatives: z.object({
    rakennuttajaUser: nonEmptyString.nullable(),
    suunnitteluttajaUser: nonEmptyString.nullable(),
  }),
  budgetYear: z.number(),
  committee: dbInvestmentProjectObjectSchema.shape.committee,
  amount: z.number().nullable(),
  actual: z.number().nullable(),
  forecast: z.number().nullable(),
  estimate: z.number().nullable(),
  contractPrice: z.number().nullable(),
  kayttosuunnitelmanMuutos: z.number().nullable(),
  environmentalInvestmentReason: environmentalCodesSchema,
  permissionCtx: z.object({
    writeUsers: z.array(nonEmptyString),
    owner: nonEmptyString,
  }),
  projectDescription: z.string().nullable(),
  projectPublicDescription: z.string().nullable(),
  objectDescription: z.string().nullable(),
  objectPublicDescription: z.string().nullable(),
  sapWbsId: dbInvestmentProjectObjectSchema.shape.sapWBSId.optional(),
  sapProjectId: dbProjectSchema.shape.sapProjectId.optional(),
  companyContacts: z.array(projectObjectUserRoleSchema),
  objectRoles: z.array(projectObjectUserRoleSchema),
});

const workTableColumnKeys = workTableRowSchema.keyof().exclude(['id', 'permissionCtx']);
export type WorkTableColumn = z.infer<typeof workTableColumnKeys>;
const reportTemplate = z.enum(['print', 'basic', 'expences', 'roles', 'investmentTypeListing']);

export const workTableSearchSchema = z.object({
  projectName: z.string().optional(),
  projectObjectName: z.string().optional(),
  objectStartDate: dbInvestmentProjectObjectSchema.shape.startDate.optional().nullable(),
  objectEndDate: dbInvestmentProjectObjectSchema.shape.endDate.optional().nullable(),
  objectType: z.array(dbInvestmentProjectObjectSchema.shape.objectType).optional(),
  objectCategory: dbInvestmentProjectObjectSchema.shape.objectCategory.optional(),
  objectUsage: dbInvestmentProjectObjectSchema.shape.objectUsage.optional(),
  lifecycleState: z.array(dbInvestmentProjectObjectSchema.shape.lifecycleState).optional(),
  objectStage: z.array(dbInvestmentProjectObjectSchema.shape.objectStage).optional(),
  objectParticipantUser: nonEmptyString.optional(),
  reportTemplate: reportTemplate.optional(),
  rakennuttajaUsers: z.array(nonEmptyString).optional(),
  suunnitteluttajaUsers: z.array(nonEmptyString).optional(),
  company: z.array(nonEmptyString).optional(),
  committee: z.array(nonEmptyString).optional(),
  projectTarget: z.array(nonEmptyString).optional(),
  projectPalmGrouping: z.array(nonEmptyString).optional(),
  objectPalmGrouping: z.array(nonEmptyString).optional(),
  environmentalInvestmentReason: z.array(nonEmptyString).optional(),
});

export type WorkTableSearch = z.infer<typeof workTableSearchSchema>;

export const workTableColumnCodesSchema = z.object({
  lifecycleState: codeListIdSchema.extract(['KohteenElinkaarentila']),
  committee: codeListIdSchema.extract(['Lautakunta']),
  objectType: codeListIdSchema.extract(['KohdeTyyppi']),
  objectCategory: codeListIdSchema.extract(['KohteenOmaisuusLuokka']),
  objectUsage: codeListIdSchema.extract(['KohteenToiminnallinenKayttoTarkoitus']),
  objectRoles: codeListIdSchema.extract(['KohdeKayttajaRooli']),
  objectStage: codeListIdSchema.extract(['KohteenLaji']),
  environmentalInvestmentReason: codeListIdSchema.extract(['YmpäristönsuojelunSyy']),
});

export const workTableColumnCodes = workTableColumnCodesSchema.parse({
  lifecycleState: 'KohteenElinkaarentila',
  committee: 'Lautakunta',
  objectType: 'KohdeTyyppi',
  objectCategory: 'KohteenOmaisuusLuokka',
  objectUsage: 'KohteenToiminnallinenKayttoTarkoitus',
  objectRoles: 'KohdeKayttajaRooli',
  objectStage: 'KohteenLaji',
  environmentalInvestmentReason: 'YmpäristönsuojelunSyy',
});

export const workTableColumnCodeKeys = workTableColumnCodesSchema.keyof();

export const workTableRowUpdateSchema = workTableRowSchema
  .omit({
    id: true,
    projectLink: true,
  })
  .extend({ environmentalInvestmentReason: requiredEnvironmentalCodesSchema })
  .partial();

export type WorkTableRow = z.infer<typeof workTableRowSchema>;

export type WorkTableRowUpdate = z.infer<typeof workTableRowUpdateSchema>;

export const workTableUpdateSchema = z.record(workTableRowUpdateSchema);

export type WorkTableUpdate = z.infer<typeof workTableUpdateSchema>;

export type ReportTemplate = z.infer<typeof reportTemplate>;

export const templateColumns: Record<ReportTemplate, WorkTableColumn[]> = {
  print: [
    'projectLink',
    'objectName',
    'lifecycleState',
    'objectStage',
    'objectDateRange',
    'objectType',
    'committee',
    'objectCategory',
    'objectUsage',
    'operatives',
    'estimate',
    'amount',
    'actual',
    'forecast',
    'kayttosuunnitelmanMuutos',
    'environmentalInvestmentReason',
    'sapProjectId',
    'sapWbsId',
  ],
  investmentTypeListing: [
    'projectLink',
    'objectName',
    'objectType',
    'estimate',
    'amount',
    'objectDescription',
  ],
  basic: [
    'projectLink',
    'projectDescription',
    'projectPublicDescription',
    'projectDateRange',
    'sapProjectId',
    'objectName',
    'objectDescription',
    'objectPublicDescription',
    'objectDateRange',
    'sapWbsId',
    'operatives',
  ],
  expences: [
    'projectLink',
    'projectDescription',
    'projectDateRange',
    'sapProjectId',
    'objectName',
    'objectDescription',
    'objectDateRange',
    'sapWbsId',
    'operatives',
    'estimate',
    'amount',
    'contractPrice',
    'actual',
    'forecast',
    'kayttosuunnitelmanMuutos',
    'companyContacts',
  ],
  roles: ['projectLink', 'objectName', 'objectDateRange', 'operatives', 'objectRoles'],
} as const;
