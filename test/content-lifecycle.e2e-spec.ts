import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from 'src/app.module';

/**
 * Full content lifecycle E2E:
 *   register admin -> create content type -> create entry -> update (version)
 *   -> publish -> read via delivery API -> unpublish.
 *
 * Requires the docker-compose stack (postgres, redis, elasticsearch, minio)
 * and a migrated database. Run with: npm run test:e2e
 */
describe('Content lifecycle (e2e)', () => {
  let app: INestApplication;
  let token: string;
  let apiKey: string;
  const suffix = Date.now();
  const typeSlug = `article_${suffix}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const reg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: `admin_${suffix}@test.local`, password: 'password123', name: 'Admin' });
    token = reg.body.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a content type', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/content-types')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: `Article ${suffix}`,
        slug: typeSlug,
        fields_schema: [
          { name: 'title', type: 'string', required: true, isTitle: true },
          { name: 'body', type: 'richtext' },
        ],
      })
      .expect(201);
    expect(res.body.slug).toBe(typeSlug);
  });

  let entryId: string;

  it('creates, updates, and publishes an entry', async () => {
    const created = await request(app.getHttpServer())
      .post(`/api/v1/content/${typeSlug}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ data: { title: 'Hello World', body: 'draft body' } })
      .expect(201);
    entryId = created.body.id;
    expect(created.body.status).toBe('draft');
    expect(created.body.slug).toBe('hello-world');

    await request(app.getHttpServer())
      .put(`/api/v1/content/${typeSlug}/${entryId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ data: { title: 'Hello World', body: 'edited body' }, change_message: 'edit' })
      .expect(200);

    const versions = await request(app.getHttpServer())
      .get(`/api/v1/content/${typeSlug}/${entryId}/versions`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(versions.body.length).toBeGreaterThanOrEqual(2);

    await request(app.getHttpServer())
      .post(`/api/v1/content/${typeSlug}/${entryId}/publish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
  });

  it('exposes the published entry via the delivery API', async () => {
    const keyRes = await request(app.getHttpServer())
      .post('/api/v1/api-keys')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'frontend' })
      .expect(201);
    apiKey = keyRes.body.key;

    const res = await request(app.getHttpServer())
      .get(`/api/v1/delivery/${typeSlug}/hello-world`)
      .set('X-API-Key', apiKey)
      .expect(200);
    expect(res.body.data.title).toBe('Hello World');
    expect(res.body.slug).toBe('hello-world');
  });

  it('hides the entry after unpublish', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/content/${typeSlug}/${entryId}/unpublish`)
      .set('Authorization', `Bearer ${token}`)
      .expect(201);

    await request(app.getHttpServer())
      .get(`/api/v1/delivery/${typeSlug}/hello-world`)
      .set('X-API-Key', apiKey)
      .expect(404);
  });
});
