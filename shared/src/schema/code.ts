import { z } from 'zod';

import { Language, languages } from '../language/index.js';

export const EXPLICIT_EMPTY = '0';

const emptyValueSchema = z.literal(EXPLICIT_EMPTY);

const codeIdRegex = /^\d{0,4}$/;

export const codeId = z.string().regex(codeIdRegex);

/**
 * "Ei välitöntä ympäristöinvestointia" in the code list YmpäristönsuojelunSyy. Excludes all other
 * environmental codes, and its number is not shown to users.
 */
export const NO_ENVIRONMENTAL_REASON = '000';

/** 6XX codes come only from SAP and can't be selected for project objects. */
export function isProjectObjectEnvironmentalCode(id: string) {
  return !id.startsWith('6');
}

export const environmentalCodesSchema = z
  .array(codeId)
  .refine((ids) => ids.every(isProjectObjectEnvironmentalCode))
  .refine((ids) => ids.length <= 1 || !ids.includes(NO_ENVIRONMENTAL_REASON));

/** For saving: at least one code must be selected, NO_ENVIRONMENTAL_REASON if nothing else applies. */
export const requiredEnvironmentalCodesSchema = environmentalCodesSchema.refine(
  (ids) => ids.length > 0,
);

export const codeListIdSchema = z.enum([
  'Rahoitusmalli',
  'HankeTyyppi',
  'LiittyvanHankkeenTyyppi',
  'HankkeenElinkaarentila',
  'HankkeenToimielin',
  'KohteenLaji',
  'KohteenElinkaarentila',
  'KohdeTyyppi',
  'KohteenOmaisuusLuokka',
  'KohteenToiminnallinenKayttoTarkoitus',
  'KohteenMaanomistusLaji',
  'KohteenSuhdePeruskiinteistoon',
  'Lautakunta',
  'TehtäväTyyppi',
  'TehtävänElinkaarentila',
  'AsemakaavaHanketyyppi',
  'AsemakaavaSuunnittelualue',
  'Kumppani',
  'YmpäristönsuojelunSyy',
  'KohdeKayttajaRooli',
  'InvestointiKohdeKayttajaRooli',
  'KohteenToteutustapa',
  'HankkeenSitovuus',
  'PalmKoritus',
  'Hankeluokka',
  'Palveluluokka',
  'AlvKanta',
]);

export const codeIdSchema = z.object({
  codeListId: codeListIdSchema,
  id: codeId,
});

export const codeSchema = z.object({
  id: codeIdSchema,
  text: z.object(
    languages.reduce(
      (object, language) => ({ ...object, [language]: z.string() }),
      {} as { [language in Language]: z.ZodString },
    ),
  ),
});
//{ type: 'alphabetical' } | { type: 'custom'; ids: string[] }
const orderingOptionsSchema = z.object({
  type: z.enum(['alphabetical', 'custom']),
  ids: z.array(z.string()).optional(),
});

export type Code = z.infer<typeof codeSchema>;
export type CodeId = z.infer<typeof codeIdSchema>;
export type OrderingOptions = z.infer<typeof orderingOptionsSchema>;

export const codeSearchSchema = z.object({
  codeListId: codeListIdSchema,
  allowEmptySelection: z.boolean().optional(),
});

/** Code text prefixed with the code number, e.g. "411 Ulkoilmansuojelu". */
export function getCodeLabelWithId(code: Code, language: Language) {
  const hideId =
    code.id.id === EXPLICIT_EMPTY ||
    (code.id.codeListId === 'YmpäristönsuojelunSyy' && code.id.id === NO_ENVIRONMENTAL_REASON);
  return hideId ? code.text[language] : `${code.id.id} ${code.text[language]}`;
}
