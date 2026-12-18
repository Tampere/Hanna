import { useAtomValue } from 'jotai';
import { ReactElement, useMemo } from 'react';

import { trpc } from '@frontend/client';
import { langAtom } from '@frontend/stores/lang';

import { type Code, type CodeId, getCodeLabelWithId } from '@shared/schema/code';

import { ObjectCategoryIcon } from '../icons/ObjectCategoryIcon';
import { ObjectStageIcon } from '../icons/ObjectStageIcon';
import { MultiSelect } from './MultiSelect';

type Props = {
  id?: string;
  codeListId: CodeId['codeListId'];
  readOnly?: boolean;
  onBlur?: () => void;
  getLabel?: (code: Code) => string;
  showIdInLabel?: boolean;
  allowEmptySelection?: boolean;
  disableClearable?: boolean;
  endAdornment?: ReactElement;
  /** Limits the selectable codes. */
  filterCode?: (code: Code) => boolean;
  tagIconElement?: (id: string | null) => ReactElement | undefined;
} & (
  | {
      multiple: true;
      value?: CodeId['id'][];
      onChange: (newValue: CodeId['id'][]) => void;
      maxTags?: number;
    }
  | {
      multiple?: false;
      value?: CodeId['id'];
      onChange: (newValue: CodeId['id'] | null) => void;
      maxTags?: never;
    }
);

export function CodeSelect({
  id,
  codeListId,
  multiple,
  value,
  readOnly,
  onChange,
  onBlur,
  showIdInLabel,
  maxTags,
  allowEmptySelection,
  disableClearable,
  endAdornment,
  filterCode,
  tagIconElement,
}: Props) {
  const codes = trpc.code.get.useQuery(
    { codeListId, allowEmptySelection },
    { staleTime: 60 * 60 * 1000 },
  );
  const lang = useAtomValue(langAtom);

  function getCode(id: string) {
    return codes.data?.find((code) => code.id.id === id);
  }

  function getLabel(code: Code) {
    return showIdInLabel ? getCodeLabelWithId(code, lang) : code.text[lang];
  }

  function getOptionIconElementProp(codeListId: CodeId['codeListId']) {
    switch (codeListId) {
      case 'KohteenOmaisuusLuokka':
        return { optionIconElement: (id: string | null) => <ObjectCategoryIcon id={id} /> };
      case 'KohteenLaji':
        return { optionIconElement: (id: string | null) => <ObjectStageIcon id={id} /> };
      default:
        return null;
    }
  }

  const options = (filterCode ? codes.data?.filter(filterCode) : codes.data) ?? [];

  const selection = useMemo(() => {
    if (!value) {
      return multiple ? [] : null;
    }
    return multiple ? value.map(getCode).filter(Boolean) : getCode(value);
  }, [multiple, value, codes.data]);

  return multiple ? (
    <MultiSelect
      disableClearable={disableClearable ?? false}
      id={id}
      readOnly={readOnly}
      onBlur={onBlur}
      options={options}
      loading={codes.isLoading}
      getOptionLabel={getLabel}
      getOptionId={(code) => code.id.id}
      {...getOptionIconElementProp(codeListId)}
      value={selection as Code[]}
      onChange={(value) => {
        onChange(value?.map((option) => option.id.id) ?? []);
      }}
      multiple
      maxTags={maxTags}
      endAdornment={endAdornment}
      tagIconElement={tagIconElement}
    />
  ) : (
    <MultiSelect
      disableClearable={disableClearable ?? false}
      id={id}
      readOnly={readOnly}
      onBlur={onBlur}
      options={options}
      loading={codes.isLoading}
      getOptionLabel={getLabel}
      getOptionId={(code) => code.id.id}
      {...getOptionIconElementProp(codeListId)}
      value={selection as Code}
      onChange={(option) => {
        onChange(option?.id?.id ?? null);
      }}
      multiple={false}
      endAdornment={endAdornment}
      tagIconElement={tagIconElement}
    />
  );
}
