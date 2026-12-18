import { Check, Error, Warning } from '@mui/icons-material';
import { CircularProgress, Tooltip } from '@mui/material';

import { trpc } from '@frontend/client';
import { useTranslations } from '@frontend/stores/lang';

import {
  type CodeId,
  NO_ENVIRONMENTAL_REASON,
  isProjectObjectEnvironmentalCode,
} from '@shared/schema/code';

import { CodeSelect } from './CodeSelect';

type Props = {
  id?: string;
  value?: CodeId['id'][];
  onChange: (newValue: CodeId['id'][]) => void;
  onBlur?: () => void;
  readOnly?: boolean;
  /** When given, selected codes are compared to the codes of the WBS in SAP. */
  sapWbsId?: string | null;
};

/** NO_ENVIRONMENTAL_REASON and the other codes exclude each other: the latest selection wins. */
function resolveExclusiveSelection(previous: CodeId['id'][], selected: CodeId['id'][]) {
  if (selected.length <= 1 || !selected.includes(NO_ENVIRONMENTAL_REASON)) return selected;
  return previous.includes(NO_ENVIRONMENTAL_REASON)
    ? selected.filter((id) => id !== NO_ENVIRONMENTAL_REASON)
    : [NO_ENVIRONMENTAL_REASON];
}

export function EnvironmentalCodeSelect({ sapWbsId, value = [], onChange, ...props }: Props) {
  const tr = useTranslations();
  const sapCodes = trpc.sap.getEnvironmentalCodesForWbs.useQuery(
    { wbsId: sapWbsId ?? '' },
    { enabled: Boolean(sapWbsId) },
  );

  function matchesSap(id: string | null) {
    if (!sapWbsId || !id || !sapCodes.data) return false;
    return id === NO_ENVIRONMENTAL_REASON ? sapCodes.data.length === 0 : sapCodes.data.includes(id);
  }

  function getStatusIcon() {
    if (!sapWbsId || value.length === 0) return undefined;
    if (sapCodes.isLoading) {
      return (
        <Tooltip placement="top" title={tr('environmentalCodeSelect.loading')}>
          <div style={{ display: 'flex' }}>
            <CircularProgress size={20} />
          </div>
        </Tooltip>
      );
    }
    if (sapCodes.isError) {
      return (
        <Tooltip placement="top" title={tr('environmentalCodeSelect.error')}>
          <Warning style={{ color: 'red' }} />
        </Tooltip>
      );
    }
    return value.some(matchesSap) ? (
      <Tooltip placement="top" title={tr('environmentalCodeSelect.valid')}>
        <Check style={{ color: 'green' }} />
      </Tooltip>
    ) : (
      <Tooltip placement="top" title={tr('environmentalCodeSelect.invalid')}>
        <Error style={{ color: 'orange' }} />
      </Tooltip>
    );
  }

  return (
    <CodeSelect
      {...props}
      codeListId="YmpäristönsuojelunSyy"
      multiple
      showIdInLabel
      filterCode={(code) => isProjectObjectEnvironmentalCode(code.id.id)}
      value={value}
      onChange={(selected) => onChange(resolveExclusiveSelection(value, selected))}
      tagIconElement={(id) =>
        matchesSap(id) ? <Check style={{ color: 'green' }} fontSize="small" /> : undefined
      }
      endAdornment={getStatusIcon()}
    />
  );
}
