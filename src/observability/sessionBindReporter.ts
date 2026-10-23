import * as Sentry from '@sentry/react-native';

import type { BindReporter } from '../supabase/sessionBindTypes';

/**
 * Where the session bind (SIM-236) reports: breadcrumbs under `auth`, a refusal as a message, an
 * outage as a fresh Error. Here, beside the Sentry service, because every call must reach the
 * scrubber through Sentry.init's hooks (sentryPrivacyContract.test.ts). The bind passes only
 * fixed-vocabulary tags: never a token, an id_token, a nonce or a response body.
 */
export const sessionBindReporter: BindReporter = {
  breadcrumb: (message, data, level) => Sentry.addBreadcrumb({ category: 'auth', message, level, data }),
  message: (message, level, tags) => {
    Sentry.captureMessage(message, { level, tags });
  },
  // A fresh Error: a FunctionsHttpError carries the Response, and its message could echo a request.
  exception: (message, tags) => {
    Sentry.captureException(new Error(message), { tags });
  },
};
