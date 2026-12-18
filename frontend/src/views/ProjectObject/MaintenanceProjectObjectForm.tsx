import { css } from '@emotion/react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Box, Button, TextField } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useAtomValue, useSetAtom } from 'jotai';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useLocation, useNavigate } from 'react-router';

import { trpc } from '@frontend/client';
import {
  FormDatePicker,
  FormField,
  getDateFieldErrorMessage,
  getFormValidator,
} from '@frontend/components/forms';
import { CodeSelect } from '@frontend/components/forms/CodeSelect';
import { EnvironmentalCodeSelect } from '@frontend/components/forms/EnvironmentalCodeSelect';
import { FormCheckBox } from '@frontend/components/forms/FormCheckBox';
import { SectionTitle } from '@frontend/components/forms/SectionTitle';
import { useNotifications } from '@frontend/services/notification';
import { useTranslations } from '@frontend/stores/lang';
import {
  SKIP_NAVIGATION_BLOCKER_STATE,
  useNavigationBlocker,
} from '@frontend/stores/navigationBlocker';
import { dirtyAndValidFieldsAtom, projectEditingAtom } from '@frontend/stores/projectView';
import { pendingSapIdentifierRequestAtom } from '@frontend/stores/sapIdentifier';
import { ProjectTypePath } from '@frontend/types';
import { getRequiredFields } from '@frontend/utils/form';
import { SapWBSSelect } from '@frontend/views/ProjectObject/SapWBSSelect';
import { SapIdentifierFormCheckbox } from '@frontend/components/SapIdentifier/SapIdentifierFormCheckbox';

import { isTranslationKey } from '@shared/language';
import {
  UpsertMaintenanceProjectObject,
  newMaintenanceProjectObjectSchema,
  upsertMaintenanceProjectObjectSchema,
} from '@shared/schema/projectObject/maintenance';

import { ProjectObjectFormUserRoles } from './ProjectObjectFormUserRoles';

const newProjectFormStyle = css`
  display: grid;
  margin-top: 16px;
`;

interface Props {
  projectId: string;
  projectType: ProjectTypePath;
  projectObject?: UpsertMaintenanceProjectObject | null;
  setProjectId?: (projectId: string) => void;
  userIsOwner?: boolean;
  userCanWrite?: boolean;
}

function copyGeomToFeatures(geometryDump?: string[] | null): string | null {
  if (!geometryDump?.length) return null;
  return JSON.stringify(geometryDump.map((g) => ({ type: 'Feature', geometry: JSON.parse(g) })));
}

export const MaintenanceProjectObjectForm = forwardRef(function MaintenanceProjectObjectForm(
  props: Readonly<Props>,
  ref,
) {
  const tr = useTranslations();
  const notify = useNotifications();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  // When copying, location.state.copyFrom holds the source object; only applies to new objects
  const copySource = !props.projectObject ? location.state?.copyFrom ?? null : null;
  const setDirtyAndValidViews = useSetAtom(dirtyAndValidFieldsAtom);
  const editing = useAtomValue(projectEditingAtom);
  const [newProjectObjectIds, setNewProjectObjectIds] = useState<{
    projectObjectId: string;
    projectId: string;
  } | null>(null);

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
      onCancel: () => {
        form.reset();
      },
    }),
    [],
  );

  const { maintenanceProject } = trpc.useUtils();

  const projectUpsert = trpc.maintenanceProject.upsert.useMutation({
    onSuccess: () => {
      notify({
        severity: 'success',
        title: tr('projectObject.notifyProjectDateRangeUpdated'),
        duration: 5000,
      });
      form.trigger(['startDate', 'endDate']);
    },
    onError: async (e) => {
      const messageArray = e.message.split('"').filter((item) => isTranslationKey(item));

      notify({
        severity: 'error',
        title: tr('projectObject.notifyProjectDateRangeUpdateError'),
        duration: 5000,
        message: messageArray
          .map((item) => {
            if (item === 'project.error.budgetNotIncludedForOngoing') {
              return tr(item, (dayjs().year() + 5).toString());
            }
            return tr(item);
          })
          .join('\n'),
      });
    },
  });

  async function handleProjectDateUpsert(
    projectId: string,
    startDate?: string | null,
    endDate?: string | null,
  ) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { geom, ...projectData } = await maintenanceProject.get.fetch({ projectId });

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
    const schemaValidation = zodResolver(upsertMaintenanceProjectObjectSchema);
    return getFormValidator<UpsertMaintenanceProjectObject>(
      schemaValidation,
      projectObject.upsertValidate.fetch,
    );
  }, []);

  const form = useForm<UpsertMaintenanceProjectObject>({
    mode: 'all',
    resolver: formValidator,
    context: {
      requiredFields: getRequiredFields(newMaintenanceProjectObjectSchema),
      getErrors: () => form.formState.errors,
    },
    defaultValues: props.projectObject
      ? {
          ...props.projectObject,
          contract: props.projectObject?.contract ?? '',
          poNumber: props.projectObject?.poNumber ?? '',
          procurementMethod: props.projectObject?.procurementMethod,
        }
      : copySource
        ? {
            projectId: props.projectId,
            objectName: `${copySource.objectName} - kopio`,
            description: copySource.description ?? '',
            publicDescription: copySource.publicDescription ?? '',
            lifecycleState: copySource.lifecycleState,
            objectCategory: copySource.objectCategory ?? [],
            objectUsage: copySource.objectUsage ?? [],
            environmentalInvestmentReason: copySource.environmentalInvestmentReason ?? [],
            objectUserRoles: copySource.objectUserRoles ?? [],
            geom: copyGeomToFeatures(copySource.geometryDump),
            contract: copySource.contract ?? '',
            poNumber: copySource.poNumber ?? '',
            procurementMethod: copySource.procurementMethod ?? undefined,
            // Not copied: projectObjectId, sapWBSId, height, startDate, endDate, budgetUpdate
            startDate: '',
            endDate: '',
          }
        : {
            projectId: props.projectId,
            objectName: '',
            description: '',
            publicDescription: '',
            startDate: '',
            endDate: '',
            contract: '',
            poNumber: '',
            procurementMethod: undefined,
            environmentalInvestmentReason: [],
            objectUserRoles: [],
          },
  });

  const {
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
      reset({
        ...props.projectObject,
        contract: props.projectObject?.contract ?? '',
        poNumber: props.projectObject?.poNumber ?? '',
        procurementMethod: props.projectObject?.procurementMethod,
      });
    } else if (copySource) {
      reset({
        projectId: props.projectId,
        objectName: `${copySource.objectName} - kopio`,
        description: copySource.description ?? '',
        publicDescription: copySource.publicDescription ?? '',
        lifecycleState: copySource.lifecycleState,
        objectCategory: copySource.objectCategory ?? [],
        objectUsage: copySource.objectUsage ?? [],
        environmentalInvestmentReason: copySource.environmentalInvestmentReason ?? [],
        objectUserRoles: copySource.objectUserRoles ?? [],
        geom: copyGeomToFeatures(copySource.geometryDump),
        contract: copySource.contract ?? '',
        poNumber: copySource.poNumber ?? '',
        procurementMethod: copySource.procurementMethod ?? undefined,
        startDate: '',
        endDate: '',
      });
    }
  }, [props.projectObject]);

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
  const endDateWatch = watch('endDate');
  const formSapWBSId = watch('sapWBSId');

  // "Ilmoita samalla talousjärjestelmään": open the request dialog after a successful save
  const [requestSapIdentifier, setRequestSapIdentifier] = useState(false);
  const setPendingSapRequest = useSetAtom(pendingSapIdentifierRequestAtom);

  const projectObjectUpsert = trpc.maintenanceProjectObject.upsert.useMutation({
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
            ['maintenanceProjectObject', 'get'],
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

  useEffect(() => {
    if (!props.projectObject) {
      setDirtyAndValidViews((prev) => ({ ...prev, form: { isDirty, isValid } }));
    } else {
      setDirtyAndValidViews((prev) => ({
        ...prev,
        form: { isValid, isDirty },
      }));
    }
  }, [props.projectObject, isValid, isDirty]);

  const onSubmit = (data: UpsertMaintenanceProjectObject, geom?: string) => {
    return projectObjectUpsert.mutateAsync({ ...data, geom: geom ?? data.geom ?? null });
  };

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

  return (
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
          helpTooltip={tr('projectObject.nameTooltip')}
          errorTooltip={tr('projectObject.nameErrorTooltip')}
          component={(field) => (
            <TextField {...readonlyProps} {...field} inputRef={nameFieldRef} size="small" />
          )}
        />

        <FormField
          formField="description"
          label={tr('projectObject.descriptionLabel')}
          helpTooltip={tr('projectObject.descriptionTooltip')}
          errorTooltip={tr('projectObject.descriptionErrorTooltip')}
          component={(field) => <TextField {...readonlyProps} {...field} minRows={2} multiline />}
        />

        <FormField
          formField="publicDescription"
          label={tr('projectObject.publicDescriptionLabel')}
          helpTooltip={tr('projectObject.publicDescriptionTooltip')}
          errorTooltip={tr('projectObject.publicDescriptionErrorTooltip')}
          component={(field) => <TextField {...readonlyProps} {...field} minRows={2} multiline />}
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
          formField="startDate"
          label={tr('projectObject.startDateLabel')}
          errorTooltip={getDateFieldErrorMessage(
            errors.startDate?.message ?? null,
            tr('projectObject.startDateTooltip'),
          )}
          component={(field) => (
            <FormDatePicker
              {...(getValues('endDate') !== 'Infinity' && {
                maxDate: dayjs(getValues('endDate')).subtract(1, 'day'),
              })}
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
            [dayjs().add(5, 'year').year().toString()],
          )}
          component={(field) => (
            <Box
              css={css`
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 1rem;
                & .MuiFormControl-root {
                  flex: 1 1 185px;
                }
              `}
            >
              <FormDatePicker
                minDate={dayjs(getValues('startDate')).add(1, 'day')}
                readOnly={!editing || endDateWatch === 'infinity'}
                field={{
                  ...field,
                  onChange: (value) => {
                    field.onChange(value);
                    // Trigger also start date validation to check if already provided start date is outside of project date range
                    form.trigger('startDate');
                  },
                }}
              />
              <FormCheckBox
                cssProp={css`
                  flex: 1;
                  margin-right: 0;
                  justify-content: flex-end;
                `}
                disabled={!editing}
                onChange={() => {
                  if (endDateWatch === 'infinity') {
                    setValue('endDate', '');
                  } else {
                    field.onChange('infinity');
                  }
                }}
                checked={endDateWatch === 'infinity'}
                label={tr('maintenanceProject.ongoing')}
              />
            </Box>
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
          formField="contract"
          label={tr('maintenanceProjectObject.contract')}
          component={(field) => <TextField {...readonlyProps} {...field} size="small" />}
        />
        <FormField
          formField="poNumber"
          label={tr('maintenanceProjectObject.poNumber')}
          errorTooltip="ostotilausnumero"
          component={(field) => <TextField {...readonlyProps} {...field} size="small" />}
        />
        <FormField
          formField="procurementMethod"
          label={tr('maintenanceProjectObject.procurementMethod')}
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          component={({ ref, ...field }) => (
            <CodeSelect
              {...field}
              multiple={false}
              codeListId="KohteenToteutustapa"
              readOnly={!editing}
            />
          )}
        />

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
          formField="objectUserRoles"
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          component={({ ref, ...field }) => (
            <ProjectObjectFormUserRoles {...field} readOnly={!editing} />
          )}
        />
        <Box
          css={css`
            display: flex;
            flex-direction: column;
          `}
        ></Box>
      </form>
    </FormProvider>
  );
});
