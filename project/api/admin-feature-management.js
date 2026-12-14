import {createAdminFeatureManagementHandler} from '../server/admin-feature-management.js';

export const createHandler = options => createAdminFeatureManagementHandler(options);
export default createAdminFeatureManagementHandler();
