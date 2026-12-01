import { defineRailway, project, service } from 'railway/iac';

// This repository manages only its own resources in the environment.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = 'internal-management-pwa';

export default defineRailway(() => {
  const pwa = service('internal-management-pwa', {
    healthcheck: '/health',
    healthcheckTimeout: 60,
  });

  return project('moly_managerment', {
    resources: [pwa],
  });
});
