import { CheckBox, CheckBoxOutlineBlank } from '@mui/icons-material';
import { Box, Checkbox, Typography, css } from '@mui/material';
import { useMemo } from 'react';

import { trpc } from '@frontend/client';
import { useTranslations } from '@frontend/stores/lang';

import type { ProjectObjectUserRole } from '@shared/schema/projectObject/base';

import { MultiSelect } from './MultiSelect';

function AssigneeSelectionLabel({
  assigneeId,
  roleOptions,
}: {
  assigneeId: string | null;
  roleOptions: RoleAssignee[];
}) {
  const assignee = roleOptions.find((assignee) => assignee.id === assigneeId);
  if (!assignee) {
    return '';
  }
  return (
    <Box
      css={css`
        display: flex;
        flex-direction: column;
        overflow: hidden;
      `}
    >
      <span
        css={css`
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        `}
      >
        {assignee.name}
      </span>
      <span
        css={css`
          font-size: 12px;
          line-height: 12px;
          color: #00000099;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        `}
      >
        {assignee.description}
      </span>
    </Box>
  );
}

function ChipLabelElement({
  assigneeId,
  roleOptions,
}: {
  assigneeId: string | null;
  roleOptions: RoleAssignee[];
}) {
  const assignee = roleOptions.find((assignee) => assignee.id === assigneeId);
  if (!assignee) {
    return '';
  }
  return (
    <Typography
      css={css`
        font-size: 12px;
        line-height: 12px;
        text-overflow: ellipsis;
        white-space: nowrap;
        overflow: hidden;
      `}
    >
      {assignee.name}
      <br />
      <span
        css={css`
          font-size: 10px;
          color: #00000099;
        `}
      >
        {assignee.description}
      </span>
    </Typography>
  );
}

type RoleAssignees = Pick<ProjectObjectUserRole, 'userIds' | 'companyContactIds' | 'companyIds'>;

type Props = {
  id?: string;
  readOnly?: boolean;
  onBlur?: () => void;
  includeExternalUsers?: boolean;
} & (
  | {
      multiple: true;
      value: RoleAssignees;
      onChange: (assignees: RoleAssignees) => void;
      maxTags?: number;
    }
  | {
      multiple?: false;
      value: string;
      onChange: (assigneeId: string | null) => void;
      maxTags?: never;
    }
);

interface RoleAssignee {
  /** `company` is a company whose contact is not known yet. */
  kind: 'user' | 'contact' | 'company';
  id: string;
  name: string;
  /** Second line of the label. */
  description?: string;
  /** Company of a contact. */
  companyId?: string;
}

function getIdsOfKind(assignees: RoleAssignee[], kind: RoleAssignee['kind']) {
  return assignees.filter((assignee) => assignee.kind === kind).map((assignee) => assignee.id);
}

function hasContactFromCompany(assignees: RoleAssignee[], companyId: string) {
  return assignees.some(
    (assignee) => assignee.kind === 'contact' && assignee.companyId === companyId,
  );
}

export function RoleSelect(props: Props) {
  const {
    id,
    readOnly,
    onBlur,
    multiple,
    value,
    onChange,
    maxTags,
    includeExternalUsers = true,
  } = props;
  const tr = useTranslations();
  const noContactText = tr('projectObjectForm.noCompanyContact');
  // A company without a contact can only be selected for roles with several assignees
  const includeCompanies = Boolean(multiple && includeExternalUsers);
  const users = trpc.user.getAllNonExt.useQuery();
  const companyContacts = includeExternalUsers
    ? trpc.company.getAllContactsAndCompanies.useQuery()
    : { data: [], isLoading: false };
  const companies = trpc.company.getAll.useQuery(undefined, { enabled: includeCompanies });
  const isLoading =
    users.isLoading || companyContacts.isLoading || (includeCompanies && companies.isLoading);

  function getAssignees(assignees: RoleAssignees) {
    return roleOptions.filter(
      (assigneeOption) =>
        assignees.userIds?.includes(assigneeOption.id) ||
        assignees.companyContactIds?.includes(assigneeOption.id) ||
        assignees.companyIds?.includes(assigneeOption.id),
    );
  }

  function getAssignee(assigneeId: string) {
    return roleOptions.find((assignee: RoleAssignee) => assignee.id === assigneeId);
  }

  const roleOptions = useMemo<RoleAssignee[]>(() => {
    const userData = users.data ?? [];
    const contactsData = companyContacts.data ?? [];
    const companiesData = includeCompanies ? companies.data ?? [] : [];
    return [
      ...userData.map((user) => ({ kind: 'user' as const, id: user.id, name: user.name })),
      ...contactsData.map((contact) => ({
        kind: 'contact' as const,
        id: contact.id,
        name: contact.contactName,
        description: contact.companyName,
        companyId: contact.companyId,
      })),
      ...companiesData.map((company) => ({
        kind: 'company' as const,
        id: company.id as string,
        name: company.companyName,
        description: noContactText,
      })),
    ];
  }, [users.data, companyContacts.data, companies.data, includeCompanies, noContactText]);

  const selection = useMemo(() => {
    if (!value) {
      return multiple ? [] : null;
    }
    return multiple ? getAssignees(value) : getAssignee(value);
  }, [multiple, value, roleOptions]);

  // A company can't be selected without a contact when its contact is already selected
  const selectableOptions = useMemo(() => {
    const selected = Array.isArray(selection) ? selection : [];
    return roleOptions.filter(
      (option) =>
        option.kind !== 'company' ||
        selected.includes(option) ||
        !hasContactFromCompany(selected, option.id),
    );
  }, [roleOptions, selection]);

  const assigneeStyle = css`
    display: block;
    font-size: 14px;
    line-height: 24px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  `;

  if (readOnly) {
    if (!selection) {
      return (
        <Typography
          css={css`
            padding-left: 10px;
          `}
        >
          -
        </Typography>
      );
    }

    return multiple ? (
      <ul
        css={css`
          list-style: none;
          padding-inline-start: 10px;
          margin: 0;
          overflow: hidden;
        `}
      >
        {(selection as RoleAssignee[]).map((assignee: RoleAssignee) => (
          <li
            title={`${assignee.name}${assignee.description ? `, ${assignee.description}` : ''}`}
            key={assignee.id}
          >
            <span css={assigneeStyle}>{assignee.name}</span>
            {assignee.description && (
              <span
                css={css`
                  display: block;
                  font-size: 12px;
                  color: #00000099;
                  line-height: 12px;
                  margin-top: -4px;
                  white-space: nowrap;
                  overflow: hidden;
                  text-overflow: ellipsis;
                `}
              >
                {assignee.description}
              </span>
            )}
          </li>
        ))}
      </ul>
    ) : (
      <Typography
        css={css`
          ${assigneeStyle}
          ${css`
            padding-left: 10px;
          `}
        `}
      >
        {(selection as RoleAssignee)?.name}
        <br />
        <span>{(selection as RoleAssignee)?.description}</span>
      </Typography>
    );
  }

  return multiple ? (
    <MultiSelect
      disableClearable={true}
      id={id}
      readOnly={readOnly}
      onBlur={onBlur}
      loading={isLoading}
      value={selection as RoleAssignee[]}
      options={selectableOptions}
      getOptionId={(assignee) => assignee.id}
      onChange={(selectedAssignees) => {
        onChange({
          userIds: getIdsOfKind(selectedAssignees, 'user'),
          companyContactIds: getIdsOfKind(selectedAssignees, 'contact'),
          // Selecting a contact replaces its company selected without a contact
          companyIds: getIdsOfKind(selectedAssignees, 'company').filter(
            (companyId) => !hasContactFromCompany(selectedAssignees, companyId),
          ),
        });
      }}
      renderOption={(props, id, { selected }) => (
        <li {...props} style={{ hyphens: 'auto' }} key={id}>
          {multiple && (
            <Checkbox
              icon={<CheckBoxOutlineBlank fontSize="small" />}
              checkedIcon={<CheckBox fontSize="small" />}
              sx={{ mr: 1 }}
              checked={selected}
            />
          )}
          <AssigneeSelectionLabel assigneeId={id} roleOptions={roleOptions} />
        </li>
      )}
      optionLabelElement={(assigneeId) => (
        <ChipLabelElement assigneeId={assigneeId} roleOptions={roleOptions} />
      )}
      getOptionLabel={(assignee) =>
        `${assignee.name}${assignee.description ? `, ${assignee.description}` : ''}`
      }
      maxTags={maxTags}
      multiple
    />
  ) : (
    <MultiSelect
      id={id}
      readOnly={readOnly}
      onBlur={onBlur}
      loading={isLoading}
      value={selection as RoleAssignee}
      options={roleOptions}
      getOptionId={(assignee) => assignee.id}
      renderOption={(props, id, { selected }) => (
        <li {...props} style={{ hyphens: 'auto' }} key={id}>
          {multiple && (
            <Checkbox
              icon={<CheckBoxOutlineBlank fontSize="small" />}
              checkedIcon={<CheckBox fontSize="small" />}
              sx={{ mr: 1 }}
              checked={selected}
            />
          )}
          <AssigneeSelectionLabel assigneeId={id} roleOptions={roleOptions} />
        </li>
      )}
      optionLabelElement={(assigneeId) => (
        <ChipLabelElement assigneeId={assigneeId} roleOptions={roleOptions} />
      )}
      getOptionLabel={(assignee) =>
        `${assignee.name}${assignee.description ? `, ${assignee.description}` : ''}`
      }
      onChange={(assignee) => onChange(assignee?.id ?? null)}
      multiple={false}
    />
  );
}
