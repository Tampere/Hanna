import { Alert, Box, CircularProgress, Typography, css } from '@mui/material';
import { useEffect } from 'react';

import { trpc } from '@frontend/client';
import { useTranslations } from '@frontend/stores/lang';

import { GeneralNotificationList } from './GeneralNotificationList';

export function GeneralNotifications() {
  const generalNotifications = trpc.generalNotification.getAll.useQuery();
  const tr = useTranslations();
  const utils = trpc.useUtils();
  const markSeen = trpc.generalNotification.markSeen.useMutation({
    onSuccess: () => utils.generalNotification.getUnseenCount.invalidate(),
  });

  // Opening the view marks all current notifications as seen for this user
  useEffect(() => {
    markSeen.mutate();
  }, []);

  return (
    <Box
      css={css`
        margin-top: 16px;
        display: flex;
        flex-direction: column;
        max-height: 95%;
      `}
    >
      <Typography component="h1" variant="h4">
        {tr('pages.generalNotificationTitle')}
      </Typography>
      {generalNotifications.isLoading ? (
        <CircularProgress />
      ) : generalNotifications.isError ? (
        <Alert severity="error">{tr('generalNotifications.error')}</Alert>
      ) : (
        <GeneralNotificationList notifications={generalNotifications.data} />
      )}
    </Box>
  );
}
