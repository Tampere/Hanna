import { css } from '@emotion/react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Autocomplete, Button, Stack, TextField } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useAtomValue, useSetAtom } from 'jotai';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useLocation, useNavigate, useParams } from 'react-router';

import { trpc } from '@frontend/client';
import {
  FormDatePicker,
  FormField,
  getDateFieldErrorMessage,
  getFormValidator,
} from '@frontend/components/forms';
import { CodeSelect } from '@frontend/components/forms/CodeSelect';
import { CommitteeSelect } from '@frontend/components/forms/CommitteeSelect';
import { EnvironmentalCodeSelect } from '@frontend/components/forms/EnvironmentalCodeSelect';
import { FrameworkAgreementSelect } from '@frontend/components/forms/FrameworkAgreementSelect';
import { SectionTitle } from '@frontend/components/forms/SectionTitle';
import { useNotifications } from '@frontend/services/notification';
import { asyncUserAtom } from '@frontend/stores/auth';
import { useTranslations } from '@frontend/stores/lang';
import {
  SKIP_NAVIGATION_BLOCKER_STATE,
  useNavigationBlocker,
} from '@frontend/stores/navigationBlocker';
import { dirtyAndValidFieldsAtom, projectEditingAtom } from '@frontend/stores/projectView';
import { pendingSapIdentifierRequestAtom } from '@frontend/stores/sapIdentifier';
import { ProjectTypePath } from '@frontend/types';
import { getRange } from '@frontend/utils/array';
import { getRequiredFields } from '@frontend/utils/form';
import { SapWBSSelect } from '@frontend/views/ProjectObject/SapWBSSelect';
import { SapIdentifierFormCheckbox } from '@frontend/components/SapIdentifier/SapIdentifierFormCheckbox';

import { isTranslationKey } from '@shared/language';
import { ProjectListItem } from '@shared/schema/project';
import {
  UpsertInvestmentProjectObject,
  newInvestmentProjectObjectSchema,
  upsertInvestmentProjectObjectSchema,
} from '@shared/schema/projectObject/investment';
import { isAdmin } from '@shared/schema/userPermissions';

import { ProjectObjectFormUserRoles } from './ProjectObjectFormUserRoles';

const newProjectFormStyle = css`
  display: grid;
  margin-top: 16px;
`;

interface Props {
  projectId?: string;
  projectType: ProjectTypePath;
  projectObject?: UpsertInvestmentProjectObject | null;
  setProjectId?: (projectId: string) => void;
  userIsOwner?: boolean;
  userCanWrite?: boolean;
}

interface ProjectAutoCompleteProps {
  value?: string | null;
  onChange: (value?: string) => void;
}

function ProjectAutoComplete(props: Readonly<ProjectAutoCompleteProps>) {
  const tr = useTranslations();
  const projects = trpc.investmentProject.getParticipatedProjects.useQuery();
  const options = projects?.data ?? [];
  const selectedOption = options.find((o) => o.projectId === props.value) ?? null;

  return (
    <Autocomplete<ProjectListItem | null>
      {...props}
      value={selectedOption}
      options={options}
      noOptionsText={tr('itemSearch.noResults')}
      size="small"
      onChange={(_e, value) => {
        props.onChange(value?.projectId);
      }}
      getOptionLabel={(option) => option?.projectName ?? ''}
      renderInput={(params) => <TextField {...params} />}
      loading={projects.isLoading}
    />
  );
}

function copyGeomToFeatures(geometryDump?: string[] | null): string | null {
  if (!geometryDump?.length) return null;
  return JSON.stringify(geometryDump.map((g) => ({ type: 'Feature', geometry: JSON.parse(g) })));
}

export const InvestmentProjectObjectForm = forwardRef(function InvestmentProjectObjectForm(
  props: Readonly<Props>,
  ref,
) {
  const tr = useTranslations();
  const notify = useNotifications();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { projectId: projectIdParam } = useParams() as { projectId: string };
  // When copying, location.state.copyFrom holds the source object; only applies to new objects
  const copySource = !props.projectObject ? location.state?.copyFrom ?? null : null;
  const setDirtyAndValidViews = useSetAtom(dirtyAndValidFieldsAtom);
  const [newProjectObjectIds, setNewProjectObjectIds] = useState<{
    projectObjectId: string;
    projectId: string;
  } | null>(null);
  const editing = useAtomValue(projectEditingAtom);
  const currentUser = useAtomValue(asyncUserAtom);

  useImperativeHandle(
    ref,
    () => ({
      onSave: async (geom: string) => {
        await handleSubmit(
          async (data) => await onSubmit(data, geom),
          () => {
            notify({
              severity: 'error',
              title: tr('newProjectObject.notifyUpsertFailed'),
            });
            throw new Error('Form validation failed');
          },
        )();
      },
      saveAndReturn: (navigateTo: string, geom: string) =>
        handleSubmit((data) => saveAndReturn(data, navigateTo, geom))(),
      onCancel: () => {
        reset();
      },
    }),
    [],
  );

  const projectUpsert = trpc.investmentProject.upsert.useMutation({
    onSuccess: () => {
      notify({
        severity: 'success',
        title: tr('projectObject.notifyProjectDateRangeUpdated'),
        duration: 5000,
      });
      trigger(['startDate', 'endDate']);
    },
    onError: (e) => {
      const messageArray = e.message.split('"').filter((item) => isTranslationKey(item));

      notify({
        severity: 'error',
        title: tr('projectObject.notifyProjectDateRangeUpdateError'),
        message: messageArray.map((item) => tr(item)).join('\n'),
        duration: 5000,
      });
    },
  });
  const { investmentProject } = trpc.useUtils();

  async function handleProjectDateUpsert(
    projectId: string,
    startDate?: string | null,
    endDate?: string | null,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { geom, ...projectData } = await investmentProject.get.fetch({ projectId });

    projectUpsert.mutate({
      project: {
        ...projectData,
        projectId: projectData.parentId,
        startDate: startDate ?? projectData.startDate,
        endDate: endDate ?? projectData.endDate,
      },
    });
  }

  const readonlyProps = useMemo(() => {
    if (editing) {
      return {};
    }
    return {
      hiddenLabel: true,
      variant: 'filled',
      InputProps: { readOnly: true },
    } as const;
  }, [editing]);

  const { projectObject } = trpc.useUtils();
  const formValidator = useMemo(() => {
    const schemaValidation = zodResolver(upsertInvestmentProjectObjectSchema);
    return getFormValidator<UpsertInvestmentProjectObject>(
      schemaValidation,
      projectObject.upsertValidate.fetch,
    );
  }, []);

  const form = useForm<UpsertInvestmentProjectObject>({
    mode: 'all',
    resolver: formValidator,
    context: {
      requiredFields: getRequiredFields(newInvestmentProjectObjectSchema),
      getErrors: () => form.formState.errors,
    },
    // Copy from source or create new.
    defaultValues:
      props.projectObject ??
      (copySource
        ? {
            projectId: props.projectId ?? projectIdParam,
            objectName: `${copySource.objectName} - kopio`,
            description: copySource.description ?? '',
            publicDescription: copySource.publicDescription ?? '',
            lifecycleState: copySource.lifecycleState,
            objectStage: copySource.objectStage,
            objectType: copySource.objectType,
            objectCategory: copySource.objectCategory ?? [],
            objectUsage: copySource.objectUsage ?? [],
            committee: copySource.committee ?? '',
            palmGrouping: copySource.palmGrouping ?? '00',
            environmentalInvestmentReason: copySource.environmentalInvestmentReason ?? [],
            objectUserRoles: copySource.objectUserRoles ?? [],
            geom: copyGeomToFeatures(copySource.geometryDump),
            // Not copied: projectObjectId, sapWBSId, height, startDate, endDate, budgetUpdate,
            // frameworkAgreementId (the source's agreement may no longer be valid for a new object)
            startDate: '',
            endDate: '',
          }
        : {
            projectId: props.projectId ?? '',
            objectName: '',
            description: '',
            publicDescription: '',
            committee: '',
            startDate: '',
            endDate: '',
            environmentalInvestmentReason: [],
            objectUserRoles: [],
            palmGrouping: '00',
          }),
  });

  const {
    trigger,
    handleSubmit,
    reset,
    watch,
    formState: { isDirty, isValid, isSubmitSuccessful, errors },
    setValue,
    getValues,
  } = form;

  const nameFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      nameFieldRef.current?.focus();
    }
  }, [editing]);

  useNavigationBlocker(isDirty, 'projectObjectForm');

  useEffect(() => {
    if (props.projectObject) {
      reset(props.projectObject);
    } else if (copySource) {
      reset({
        projectId: props.projectId ?? projectIdParam,
        objectName: `${copySource.objectName} - kopio`,
        description: copySource.description ?? '',
        publicDescription: copySource.publicDescription ?? '',
        lifecycleState: copySource.lifecycleState,
        objectStage: copySource.objectStage,
        objectType: copySource.objectType,
        objectCategory: copySource.objectCategory ?? [],
        objectUsage: copySource.objectUsage ?? [],
        committee: copySource.committee ?? '',
        palmGrouping: copySource.palmGrouping ?? '00',
        environmentalInvestmentReason: copySource.environmentalInvestmentReason ?? [],
        objectUserRoles: copySource.objectUserRoles ?? [],
        geom: copyGeomToFeatures(copySource.geometryDump),
        startDate: '',
        endDate: '',
      });
    }
  }, [props.projectObject]);

  useEffect(() => {
    setDirtyAndValidViews((prev) => ({
      ...prev,
      form: { isValid: isValid && !errors.root?.committeeFinancialsError, isDirty },
    }));
  }, [props.projectObject, isValid, isDirty]);

  useEffect(() => {
    if (newProjectObjectIds) {
      // Geometry was saved together with the form; don't leave the map flagged as dirty
      setDirtyAndValidViews((prev) => ({ ...prev, map: { isDirtyAndValid: false } }));
      navigate(
        `/${props.projectType}/${newProjectObjectIds.projectId}/kohde/${newProjectObjectIds.projectObjectId}`,
        { state: SKIP_NAVIGATION_BLOCKER_STATE },
      );
      notify({
        severity: 'success',
        title: tr('newProjectObject.notifyUpsert'),
        duration: 5000,
      });
    }
  }, [newProjectObjectIds]);

  const formProjectId = watch('projectId');
  const formSapWBSId = watch('sapWBSId');

  // "Ilmoita samalla talousjärjestelmään": open the request dialog after a successful save
  const [requestSapIdentifier, setRequestSapIdentifier] = useState(false);
  const setPendingSapRequest = useSetAtom(pendingSapIdentifierRequestAtom);

  const projectObjectUpsert = trpc.investmentProjectObject.upsert.useMutation({
    onSuccess: (data) => {
      if (requestSapIdentifier && !formSapWBSId && data.projectObjectId) {
        setPendingSapRequest({ projectId: data.projectId, projectObjectId: data.projectObjectId });
      }
      setRequestSapIdentifier(false);
      if (!props.projectObject && data.projectObjectId) {
        setNewProjectObjectIds({
          projectId: data.projectId,
          projectObjectId: data.projectObjectId,
        });
        // Navigation to new project is handled in useEffect
        return;
      } else {
        queryClient.invalidateQueries({
          queryKey: [['project', 'get'], { input: { projectId: data.projectId } }],
        });
        queryClient.invalidateQueries({
          queryKey: [
            ['investmentProjectObject', 'get'],
            { input: { projectObjectId: data.projectObjectId } },
          ],
        });

        reset((currentData) => currentData);
      }
      notify({
        severity: 'success',
        title: tr('newProjectObject.notifyUpsert'),
        duration: 5000,
      });
    },
    onError: () => {
      notify({
        severity: 'error',
        title: tr('newProjectObject.notifyUpsertFailed'),
      });
    },
  });

  useEffect(() => {
    if (isSubmitSuccessful && !props.projectObject) {
      reset();
    }
  }, [isSubmitSuccessful, reset]);

  const onSubmit = (data: UpsertInvestmentProjectObject, geom?: string) => {
    if (props.projectObject && data.committee && data.committee?.length > 0) {
      const startYear = dayjs(getValues('startDate')).year();
      const endYear = dayjs(getValues('endDate')).year();
      const committee = getValues('committee') as string;
      const newBudgetCommittees = getRange(startYear, endYear).map((year) => ({
        year,
        committee,
      }));

      return projectObjectUpsert.mutateAsync({
        ...data,
        budgetUpdate: { budgetItems: newBudgetCommittees },
        geom: geom ?? null,
      });
    }
    return projectObjectUpsert.mutateAsync({ ...data, geom: geom ?? data.geom ?? null });
  };

  function saveAndReturn(data: UpsertInvestmentProjectObject, navigateTo: string, geom?: string) {
    projectObjectUpsert.mutate(
      { ...data, geom: geom ?? data.geom ?? null },
      {
        onSuccess: (data) => {
          navigate(`${navigateTo}?highlight=${data.projectObjectId}`);
        },
      },
    );
  }

  function getProjectDateAlertText() {
    const errorMessage = 'projectObject.error.projectNotIncluded';

    let text = tr('projectObjectForm.infoProjectDateOutOfRange');
    if (errors.startDate?.message === errorMessage && errors.endDate?.message === errorMessage) {
      text = `${text} ${tr('projectObjectForm.infoOutOfRangeBoth')}`;
    } else if (errors.startDate?.message === errorMessage) {
      text = `${text} ${tr('projectObjectForm.infoOutOfRangeStartDate')}`;
    } else if (errors.endDate?.message === errorMessage) {
      text = `${text} ${tr('projectObjectForm.infoOutOfRangeEndDate')}`;
    }
    return text;
  }

  const [palmIsSubmitting, setPalmIsSubmitting] = useState(false);
  const palmUpsertMutation = trpc.investmentProjectObject.palmUpsert.useMutation();

  async function onPalmSave() {
    setPalmIsSubmitting(true);
    if (props.projectId && props.projectObject && form.getValues().palmGrouping) {
      try {
        await palmUpsertMutation.mutateAsync({
          projectObjectId: form.getValues().projectObjectId ?? '',
          palmGrouping: form.getValues().palmGrouping ?? '00',
        });
      } catch {
        setPalmIsSubmitting(false);
        notify({
          severity: 'error',
          title: tr('projectObject.notifyPalmUpsertFailed'),
        });
        return;
      }
    }
    queryClient.invalidateQueries({
      queryKey: [
        ['investmentProjectObject', 'get'],
        { input: { projectObjectId: form.getValues().projectObjectId } },
      ],
    });
    notify({
      severity: 'success',
      title: tr('projectObject.notifyPalmUpsertSuccess'),
      duration: 5000,
    });
    setPalmIsSubmitting(false);
  }

  return (
    <>
      <FormProvider {...form}>
        {!props.projectObject && (
          <SectionTitle
            title={tr(copySource ? 'newProjectObject.copyFormTitle' : 'newProjectObject.title')}
          />
        )}
        {props.projectObject && <SectionTitle title={tr('projectObject.formTitle')} />}
        <form id="projectObjectForm" css={newProjectFormStyle} autoComplete="off">
          <FormField
            formField="objectName"
            label={tr('projectObject.nameLabel')}
            errorTooltip={tr('projectObject.nameErrorTooltip')}
            helpTooltip={tr('projectObject.nameTooltip')}
            component={(field) => (
              <TextField {...readonlyProps} {...field} inputRef={nameFieldRef} size="small" />
            )}
          />

          <FormField
            formField="description"
            label={tr('projectObject.descriptionLabel')}
            errorTooltip={tr('projectObject.descriptionErrorTooltip')}
            helpTooltip={tr('projectObject.descriptionTooltip')}
            component={(field) => <TextField {...readonlyProps} {...field} minRows={2} multiline />}
          />

          <FormField
            formField="publicDescription"
            label={tr('projectObject.publicDescriptionLabel')}
            errorTooltip={tr('projectObject.publicDescriptionErrorTooltip')}
            helpTooltip={tr('projectObject.publicDescriptionTooltip')}
            component={(field) => <TextField {...readonlyProps} {...field} minRows={2} multiline />}
          />

          {!props.projectId && (
            <FormField
              formField="projectId"
              label={tr('projectObject.projectLabel')}
              errorTooltip={tr('projectObject.projectTooltip')}
              // eslint-disable-next-line @typescript-eslint/no-unused-vars
              component={({ ref, ...field }) => {
                return (
                  <ProjectAutoComplete
                    {...readonlyProps}
                    {...field}
                    onChange={(value) => {
                      props.setProjectId?.(value ?? '');
                      field.onChange(value);
                      setValue('sapWBSId', null);
                      setValue('committee', '');
                    }}
                  />
                );
              }}
            />
          )}

          <FormField
            formField="objectStage"
            label={tr('projectObject.objectStageLabel')}
            errorTooltip={tr('projectObject.objectStageTooltip')}
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            component={({ ref, ...field }) => (
              <CodeSelect {...field} codeListId="KohteenLaji" readOnly={!editing} />
            )}
          />

          <FormField
            formField="lifecycleState"
            label={tr('projectObject.lifecycleStateLabel')}
            errorTooltip={tr('projectObject.lifecycleStateTooltip')}
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            component={({ ref, ...field }) => (
              <CodeSelect {...field} codeListId="KohteenElinkaarentila" readOnly={!editing} />
            )}
          />

          <FormField
            formField="objectType"
            label={tr('projectObject.objectTypeLabel')}
            errorTooltip={tr('projectObject.objectTypeTooltip')}
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            component={({ ref, ...field }) => (
              <CodeSelect {...field} codeListId="KohdeTyyppi" readOnly={!editing} />
            )}
          />

          <FormField
            formField="objectCategory"
            label={tr('projectObject.objectCategoryLabel')}
            errorTooltip={tr('projectObject.objectCategoryTooltip')}
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            component={({ ref, ...field }) => (
              <CodeSelect
                {...field}
                multiple
                codeListId="KohteenOmaisuusLuokka"
                readOnly={!editing}
              />
            )}
          />

          <FormField
            formField="objectUsage"
            label={tr('projectObject.objectUsageLabel')}
            errorTooltip={tr('projectObject.objectUsageTooltip')}
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            component={({ ref, ...field }) => (
              <CodeSelect
                {...field}
                multiple
                codeListId="KohteenToiminnallinenKayttoTarkoitus"
                readOnly={!editing}
              />
            )}
          />

          <FormField
            formField="committee"
            label={tr('projectObject.committeeLabel')}
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            component={({ ref, ...field }) => (
              <CommitteeSelect
                {...field}
                readOnly={!editing}
                projectId={projectIdParam || formProjectId}
                itemType="projectObject"
              />
            )}
          />

          <FormField
            formField="startDate"
            label={tr('projectObject.startDateLabel')}
            errorTooltip={getDateFieldErrorMessage(
              errors.startDate?.message ?? null,
              tr('projectObject.startDateTooltip'),
            )}
            component={(field) => (
              <FormDatePicker
                maxDate={dayjs(getValues('endDate')).subtract(1, 'day')}
                readOnly={!editing}
                field={field}
              />
            )}
          />

          <FormField
            formField="endDate"
            label={tr('projectObject.endDateLabel')}
            errorTooltip={getDateFieldErrorMessage(
              errors.endDate?.message ?? null,
              tr('projectObject.endDateTooltip'),
            )}
            component={(field) => (
              <FormDatePicker
                minDate={dayjs(getValues('startDate')).add(1, 'day')}
                readOnly={!editing}
                field={{
                  ...field,
                  onChange: (value) => {
                    field.onChange(value);
                    // Trigger also start date validation to check if already provided start date is outside of project date range
                    form.trigger('startDate');
                  },
                }}
              />
            )}
          />
          {(errors?.endDate?.message === 'projectObject.error.projectNotIncluded' ||
            errors?.startDate?.message === 'projectObject.error.projectNotIncluded') && (
            <Alert
              css={css`
                align-items: center;
              `}
              severity="warning"
              action={
                <Button
                  color="inherit"
                  size="small"
                  onClick={async () => {
                    const { startDate, endDate, projectId } = getValues();
                    const formErrors = errors;
                    if (projectId) {
                      await handleProjectDateUpsert(
                        projectId,
                        formErrors?.startDate ? startDate : null,
                        formErrors?.endDate ? endDate : null,
                      );
                    }
                  }}
                >
                  {tr('projectObjectForm.updateProjectDateRangeLabel')}
                </Button>
              }
            >
              {getProjectDateAlertText()}
            </Alert>
          )}

          <FormField
            formField="sapWBSId"
            label={tr('projectObject.sapWBSIdLabel')}
            errorTooltip={tr('projectObject.sapWBSIdTooltip')}
            component={(field) => (
              <SapWBSSelect projectId={formProjectId} readonlyProps={readonlyProps} field={field} />
            )}
          />
          <SapIdentifierFormCheckbox
            projectId={formProjectId}
            projectObjectId={props.projectObject?.projectObjectId ?? null}
            isProjectObject
            formIdentifier={formSapWBSId}
            editing={editing}
            checked={requestSapIdentifier}
            onChange={setRequestSapIdentifier}
          />
          <FormField
            formField="environmentalInvestmentReason"
            label={tr('projectObject.reasonForEnvironmentalInvestmentLabel')}
            errorTooltip={tr('projectObject.environmentalCodeTooltip')}
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            component={({ ref, ...field }) => (
              <EnvironmentalCodeSelect {...field} readOnly={!editing} sapWbsId={formSapWBSId} />
            )}
          />
          <FormField
            formField="frameworkAgreementId"
            label={tr('frameworkAgreement.label')}
            helpTooltip={tr('frameworkAgreement.tooltip')}
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            component={({ ref, ...field }) => (
              <FrameworkAgreementSelect
                {...field}
                readOnly={!editing}
                savedValue={props.projectObject?.frameworkAgreementId}
              />
            )}
          />
          <FormField
            formField="objectUserRoles"
            // eslint-disable-next-line @typescript-eslint/no-unused-vars
            component={({ ref, ...field }) => (
              <ProjectObjectFormUserRoles {...field} readOnly={!editing} forInvestment />
            )}
          />
        </form>
      </FormProvider>

      <FormProvider {...form}>
        <form css={newProjectFormStyle} autoComplete="off">
          <FormField
            formField="palmGrouping"
            label={tr('project.PalmGrouping')}
            component={({ id, onChange, value }) => (
              <>
                <CodeSelect
                  id={id}
                  value={value}
                  onChange={onChange}
                  codeListId="PalmKoritus"
                  readOnly={
                    (!isAdmin(currentUser.role) &&
                      !currentUser.permissions.includes('palmGrouping.write')) ||
                    editing
                  }
                />
                {!editing && isDirty && (
                  <Stack direction="row" spacing={1} justifyContent={'flex-end'} sx={{ mt: 1 }}>
                    <Button
                      variant="outlined"
                      disabled={palmIsSubmitting}
                      onClick={() => form.reset()}
                    >
                      {tr('reject')}
                    </Button>
                    <Button variant="contained" disabled={palmIsSubmitting} onClick={onPalmSave}>
                      {tr('save')}
                    </Button>
                  </Stack>
                )}
              </>
            )}
          />
        </form>
      </FormProvider>
    </>
  );
});
