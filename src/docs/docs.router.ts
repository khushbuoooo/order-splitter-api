import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';

const SPEC_FILE = '/openapi.json';
const SITE_TITLE = 'Order Splitter API';

/** Serves the OpenAPI document as JSON and the Swagger UI page that renders it. */
export function createDocsRouter(document: Record<string, unknown>): Router {
  const router = Router();
  router.get(SPEC_FILE, (_req, res) => {
    res.json(document);
  });
  router.use(
    '/',
    swaggerUi.serve,
    swaggerUi.setup(document, {
      customSiteTitle: SITE_TITLE,
      swaggerOptions: { persistAuthorization: true, displayRequestDuration: true, tryItOutEnabled: true },
    }),
  );
  return router;
}
