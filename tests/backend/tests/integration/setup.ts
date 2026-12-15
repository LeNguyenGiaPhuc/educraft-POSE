import { getIntegrationDatabaseUrl } from '../../../../backend/scripts/integration-database.mjs';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = getIntegrationDatabaseUrl();
process.env.FRONTEND_ORIGINS = 'http://localhost:5173';
process.env.SESSION_COOKIE_NAME = 'educraft_session';
process.env.SESSION_MAX_AGE_DAYS = '7';
